#!/usr/bin/env python3
"""
สร้างไฟล์ iOS Shortcut สำเร็จรูป (ยังไม่เซ็น) — token ไม่ถูกเก็บใน repo

  python3 tools/make_shortcuts.py <WEB_APP_URL> <API_TOKEN | --ask> <OUT_DIR>
  (--ask = เวอร์ชันสาธารณะ ถาม token ตอนเพิ่ม Shortcut)
  shortcuts sign --mode anyone -i <OUT_DIR>/x.unsigned.shortcut -o <OUT_DIR>/x.shortcut

ได้ 2 ไฟล์:
  ส่งสลิป        — เลือกสลิปในแอปรูปภาพ → แชร์ → ส่งสลิป (ส่งได้ทีละหลายใบ)
  บันทึกสลิปล่าสุด — อ่าน 3 รูปล่าสุดในเครื่อง ใช้กับ Automation "เมื่อปิดแอปธนาคาร"
"""
import os
import plistlib
import sys
import uuid

OBJ = '￼'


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


def post_slip_actions(url, token_value, repeat_input, notify):
    group = uid()
    ocr = uid()
    post = uid()
    end = uid()
    acts = [
        action('is.workflow.actions.repeat.each', WFInput=attach(repeat_input), GroupingIdentifier=group, WFControlFlowMode=0),
        action('is.workflow.actions.extracttextfromimage', UUID=ocr,
               WFImage=attach({'Type': 'Variable', 'VariableName': 'Repeat Item'})),
        action('is.workflow.actions.downloadurl', UUID=post, WFURL=url, WFHTTPMethod='POST', WFHTTPBodyType='JSON',
               ShowHeaders=False,
               WFJSONValues={'Value': {'WFDictionaryFieldValueItems': [
                   {'WFItemType': 0, 'WFKey': text('token'), 'WFValue': token_value},
                   {'WFItemType': 0, 'WFKey': text('text'), 'WFValue': text_var(out(ocr, 'Text from Image'))},
               ]}, 'WFSerializationType': 'WFDictionaryFieldValue'}),
        action('is.workflow.actions.repeat.each', UUID=end, GroupingIdentifier=group, WFControlFlowMode=2),
    ]
    if notify:
        acts.append(action('is.workflow.actions.showresult', Text=text_var(out(end, 'Repeat Results'))))
    return acts


def workflow(actions, share_sheet, color, glyph, questions=()):
    wf = {
        'WFWorkflowClientVersion': '2302.0.4',
        'WFWorkflowMinimumClientVersion': 900,
        'WFWorkflowMinimumClientVersionString': '900',
        'WFWorkflowIcon': {'WFWorkflowIconStartColor': color, 'WFWorkflowIconGlyphNumber': glyph},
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
    """token=None → เวอร์ชันสาธารณะ: ถาม token ตอนเพิ่ม Shortcut (ไม่มีความลับในไฟล์)"""
    def prefix():
        if token is not None:
            return [], text(token), []
        tid = uid()
        acts = [action('is.workflow.actions.gettext', UUID=tid, WFTextActionText='')]
        q = [{'ActionIndex': 0, 'Category': 'Parameter', 'DefaultValue': '', 'ParameterKey': 'WFTextActionText',
              'Text': 'วาง API Token ของคุณ (จาก setup() ใน Apps Script)'}]
        return acts, text_var(out(tid, 'Text')), q

    out_wfs = {}

    acts, tok, q = prefix()
    acts += post_slip_actions(url, tok, {'Type': 'ExtensionInput'}, notify=True)
    out_wfs['ส่งสลิป'] = workflow(acts, True, 4282601983, 59511, q)

    acts, tok, q = prefix()
    lid = uid()
    acts += [action('is.workflow.actions.getlatestphotos', UUID=lid, WFGetLatestPhotoCount=3,
                    WFGetLatestPhotosActionIncludeScreenshots=True)]
    acts += post_slip_actions(url, tok, out(lid, 'Latest Photos'), notify=False)
    out_wfs['บันทึกสลิปล่าสุด'] = workflow(acts, False, 463140863, 59511, q)

    acts, tok, q = prefix()
    pid = uid()
    acts += [action('is.workflow.actions.selectphoto', UUID=pid, WFSelectMultiplePhotos=True)]
    acts += post_slip_actions(url, tok, out(pid, 'Photos'), notify=True)
    out_wfs['นำเข้าสลิปเก่า'] = workflow(acts, False, 4271458815, 59511, q)

    acts, tok, q = prefix()
    gid = uid()
    acts += [action('is.workflow.actions.getlatestphotos', UUID=gid, WFGetLatestPhotoCount=20,
                    WFGetLatestPhotosActionIncludeScreenshots=True)]
    acts += post_slip_actions(url, tok, out(gid, 'Latest Photos'), notify=False)
    acts.append(action('is.workflow.actions.notification', WFNotificationActionTitle='เงินไปไหน',
                       WFNotificationActionBody=text('ดึงสลิปเสร็จแล้ว เปิดแอปเพื่อดูรายการ'),
                       WFNotificationActionSound=False))
    out_wfs['ดึงสลิป'] = workflow(acts, False, 4292093695, 59511, q)
    return out_wfs


def main():
    # python3 make_shortcuts.py <URL> <TOKEN|--ask> <OUT_DIR>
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
