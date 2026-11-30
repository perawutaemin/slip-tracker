#!/usr/bin/env python3
"""
สร้างไฟล์ iOS Shortcut สำเร็จรูป (ยังไม่เซ็น) — token ไม่ถูกเก็บใน repo

  python3 tools/make_shortcuts.py <WEB_APP_URL> <API_TOKEN> <OUT_DIR>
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


def post_slip_actions(url, token, repeat_input, notify):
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
                   {'WFItemType': 0, 'WFKey': text('token'), 'WFValue': text(token)},
                   {'WFItemType': 0, 'WFKey': text('text'), 'WFValue': text_var(out(ocr, 'Text from Image'))},
               ]}, 'WFSerializationType': 'WFDictionaryFieldValue'}),
        action('is.workflow.actions.repeat.each', UUID=end, GroupingIdentifier=group, WFControlFlowMode=2),
    ]
    if notify:
        acts.append(action('is.workflow.actions.showresult', Text=text_var(out(end, 'Repeat Results'))))
    return acts


def workflow(actions, share_sheet, color, glyph):
    wf = {
        'WFWorkflowClientVersion': '2302.0.4',
        'WFWorkflowMinimumClientVersion': 900,
        'WFWorkflowMinimumClientVersionString': '900',
        'WFWorkflowIcon': {'WFWorkflowIconStartColor': color, 'WFWorkflowIconGlyphNumber': glyph},
        'WFWorkflowImportQuestions': [],
        'WFWorkflowOutputContentItemClasses': [],
        'WFWorkflowActions': actions,
        'WFWorkflowTypes': ['ActionExtension'] if share_sheet else [],
        'WFWorkflowInputContentItemClasses': ['WFImageContentItem'] if share_sheet else [],
    }
    if share_sheet:
        wf['WFWorkflowHasShortcutInputVariables'] = True
    return wf


def main():
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    url, token, out_dir = sys.argv[1:]
    os.makedirs(out_dir, exist_ok=True)

    share = workflow(post_slip_actions(url, token, {'Type': 'ExtensionInput'}, notify=True),
                     share_sheet=True, color=4282601983, glyph=59511)

    latest_uuid = uid()
    latest_actions = [action('is.workflow.actions.getlatestphotos', UUID=latest_uuid, WFGetLatestPhotoCount=3,
                             WFGetLatestPhotosActionIncludeScreenshots=True)]
    latest_actions += post_slip_actions(url, token, out(latest_uuid, 'Latest Photos'), notify=False)
    latest = workflow(latest_actions, share_sheet=False, color=463140863, glyph=59511)

    # นำเข้าสลิปเก่า: เลือกหลายรูปจากคลังภาพ (เลือกจากอัลบั้มของแอปธนาคารได้)
    pick_uuid = uid()
    pick_actions = [action('is.workflow.actions.selectphoto', UUID=pick_uuid, WFSelectMultiplePhotos=True)]
    pick_actions += post_slip_actions(url, token, out(pick_uuid, 'Photos'), notify=True)
    pick = workflow(pick_actions, share_sheet=False, color=4271458815, glyph=59511)

    # ดึงสลิป: แตะจากหน้าจอโฮม → อ่าน 20 รูปล่าสุดอัตโนมัติ (ไม่ต้องเลือกรูป)
    pull_uuid = uid()
    pull_actions = [action('is.workflow.actions.getlatestphotos', UUID=pull_uuid, WFGetLatestPhotoCount=20,
                           WFGetLatestPhotosActionIncludeScreenshots=True)]
    pull_actions += post_slip_actions(url, token, out(pull_uuid, 'Latest Photos'), notify=False)
    pull_actions.append(action('is.workflow.actions.notification',
                               WFNotificationActionTitle='เงินไปไหน',
                               WFNotificationActionBody=text('ดึงสลิปเสร็จแล้ว เปิดแอปเพื่อดูรายการ'),
                               WFNotificationActionSound=False))
    pull = workflow(pull_actions, share_sheet=False, color=4292093695, glyph=59511)

    for name, wf in (('ส่งสลิป', share), ('บันทึกสลิปล่าสุด', latest), ('นำเข้าสลิปเก่า', pick), ('ดึงสลิป', pull)):
        with open(os.path.join(out_dir, f'{name}.unsigned.shortcut'), 'wb') as f:
            plistlib.dump(wf, f, fmt=plistlib.FMT_BINARY)
        print(os.path.join(out_dir, f'{name}.unsigned.shortcut'))


if __name__ == '__main__':
    main()
