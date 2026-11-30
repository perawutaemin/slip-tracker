#!/usr/bin/env python3
"""
สร้างไฟล์ iOS Shortcut สำเร็จรูป (ยังไม่เซ็น)

  python3 tools/make_shortcuts.py <WEB_APP_URL> <API_TOKEN | --ask> <OUT_DIR>
  shortcuts sign --mode anyone -i <OUT_DIR>/<name>.unsigned.shortcut -o <name>.shortcut

  --ask = เวอร์ชันสาธารณะ (ไม่มี token ในไฟล์) ถาม token ตอนกด "เพิ่ม Shortcut"

ทุกตัวทำงานแบบ batch: OCR ทุกรูปในเครื่อง → รวมข้อความคั่นด้วย ###SLIP### → ส่ง 1 ครั้ง
→ server ตอบ message สรุป (บันทึกใหม่ / มีอยู่แล้ว / อ่านไม่ออก / ข้ามสลิปเดือนก่อน)
"""
import os
import plistlib
import sys
import uuid

OBJ = '￼'
SEP = '\n###SLIP###\n'


def uid():
    return str(uuid.uuid4()).upper()


def text(s):
    return {'Value': {'string': s}, 'WFSerializationType': 'WFTextTokenString'}


def text_var(att):
    return {'Value': {'string': OBJ, 'attachmentsByRange': {'{0, 1}': att}}, 'WFSerializationType': 'WFTextTokenString'}


def attach(att):
    return {'Value': att, 'WFSerializationType': 'WFTextTokenAttachment'}


def out(action_uuid, name):
    return {'Type': 'ActionOutput', 'OutputUUID': action_uuid, 'OutputName': name}


def action(ident, **params):
    return {'WFWorkflowActionIdentifier': ident, 'WFWorkflowActionParameters': params}


def batch_actions(url, token_value, photos_input, feedback, month_only):
    """feedback: 'notify' | 'result' | None ; month_only: บันทึกเฉพาะสลิปเดือนนี้"""
    group, ocr, end, comb, post, msg = (uid() for _ in range(6))
    fields = [
        {'WFItemType': 0, 'WFKey': text('token'), 'WFValue': token_value},
        {'WFItemType': 0, 'WFKey': text('batch'), 'WFValue': text('1')},
        {'WFItemType': 0, 'WFKey': text('text'), 'WFValue': text_var(out(comb, 'Combined Text'))},
    ]
    if month_only:
        fields.append({'WFItemType': 0, 'WFKey': text('month'), 'WFValue': text('current')})
    acts = [
        action('is.workflow.actions.repeat.each', WFInput=attach(photos_input), GroupingIdentifier=group,
               WFControlFlowMode=0),
        action('is.workflow.actions.extracttextfromimage', UUID=ocr,
               WFImage=attach({'Type': 'Variable', 'VariableName': 'Repeat Item'})),
        action('is.workflow.actions.repeat.each', UUID=end, GroupingIdentifier=group, WFControlFlowMode=2),
        action('is.workflow.actions.text.combine', UUID=comb, text=attach(out(end, 'Repeat Results')),
               WFTextSeparator='Custom', WFTextCustomSeparator=SEP),
        action('is.workflow.actions.downloadurl', UUID=post, WFURL=url, WFHTTPMethod='POST', WFHTTPBodyType='JSON',
               ShowHeaders=False,
               WFJSONValues={'Value': {'WFDictionaryFieldValueItems': fields},
                             'WFSerializationType': 'WFDictionaryFieldValue'}),
    ]
    if feedback:
        acts.append(action('is.workflow.actions.getvalueforkey', UUID=msg, WFInput=attach(out(post, 'Contents of URL')),
                           WFDictionaryKey='message', WFGetDictionaryValueType='Value'))
        body = text_var(out(msg, 'Dictionary Value'))
        if feedback == 'notify':
            acts.append(action('is.workflow.actions.notification', WFNotificationActionTitle='เงินไปไหน',
                               WFNotificationActionBody=body, WFNotificationActionSound=False))
        else:
            acts.append(action('is.workflow.actions.showresult', Text=body))
    return acts


def workflow(actions, share_sheet, color, questions=()):
    wf = {
        'WFWorkflowClientVersion': '2302.0.4',
        'WFWorkflowMinimumClientVersion': 900,
        'WFWorkflowMinimumClientVersionString': '900',
        'WFWorkflowIcon': {'WFWorkflowIconStartColor': color, 'WFWorkflowIconGlyphNumber': 59511},
        'WFWorkflowImportQuestions': list(questions),
        'WFWorkflowOutputContentItemClasses': [],
        'WFWorkflowActions': actions,
        'WFWorkflowTypes': ['ActionExtension'] if share_sheet else [],
        'WFWorkflowInputContentItemClasses': ['WFImageContentItem'] if share_sheet else [],
    }
    if share_sheet:
        wf['WFWorkflowHasShortcutInputVariables'] = True
    return wf


def build(url, token):
    """token=None → เวอร์ชันสาธารณะ: ถาม token ตอนเพิ่ม Shortcut"""
    def prefix():
        if token is not None:
            return [], text(token), []
        tid = uid()
        acts = [action('is.workflow.actions.gettext', UUID=tid, WFTextActionText='')]
        q = [{'ActionIndex': 0, 'Category': 'Parameter', 'DefaultValue': '', 'ParameterKey': 'WFTextActionText',
              'Text': 'วาง API Token ของคุณ (กด “คัดลอก Token” ในแอป เงินไปไหน)'}]
        return acts, text_var(out(tid, 'Text')), q

    def latest(count, feedback, color, month_only):
        acts, tok, q = prefix()
        lid = uid()
        acts.append(action('is.workflow.actions.getlastphoto', UUID=lid, WFGetLatestPhotoCount=count,
                           WFGetLatestPhotosActionIncludeScreenshots=True))
        acts += batch_actions(url, tok, out(lid, 'Latest Photos'), feedback, month_only)
        return workflow(acts, False, color, q)

    wfs = {
        # แตะจากหน้าจอโฮม: ตรวจ 250 รูปล่าสุด บันทึกเฉพาะสลิปเดือนนี้
        'ดึงสลิป': latest(250, 'notify', 4292093695, True),
        # Automation “ปิดแอปธนาคาร”: 5 รูปล่าสุด เงียบ
        'บันทึกสลิปล่าสุด': latest(5, None, 463140863, True),
    }

    acts, tok, q = prefix()
    pid = uid()
    acts.append(action('is.workflow.actions.selectphoto', UUID=pid, WFSelectMultiplePhotos=True))
    acts += batch_actions(url, tok, out(pid, 'Photos'), 'result', False)
    wfs['นำเข้าสลิปเก่า'] = workflow(acts, False, 4271458815, q)

    acts, tok, q = prefix()
    acts += batch_actions(url, tok, {'Type': 'ExtensionInput'}, 'result', False)
    wfs['ส่งสลิป'] = workflow(acts, True, 4282601983, q)
    return wfs


def main():
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    url, token, out_dir = sys.argv[1:]
    os.makedirs(out_dir, exist_ok=True)
    for name, wf in build(url, None if token == '--ask' else token).items():
        path = os.path.join(out_dir, f'{name}.unsigned.shortcut')
        with open(path, 'wb') as f:
            plistlib.dump(wf, f, fmt=plistlib.FMT_BINARY)
        print(path)


if __name__ == '__main__':
    main()
