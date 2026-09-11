// @author ixxxxoooo
// 原生控件也使用应用语言包，外部插件不能注入宿主按钮文案。
import i18n from '@/locales';

export function nativePinLabels(): Record<string, string> {
  const t = i18n.global.t;
  return {
    title: t('pinView.nativeTitle'),
    copy: t('common.copy'),
    edit: t('pinView.reEditImage'),
    ocr: t('pinView.ocrRecognize'),
    close: t('pinView.closeHint'),
    alwaysTop: t('pinView.alwaysTop'),
    pin: t('pinView.pin'),
    unpin: t('pinView.unpin'),
    pinOn: t('pinView.pinOn'),
    pinOff: t('pinView.pinOff'),
    dismiss: t('common.close'),
    busy: t('pinView.ocrRecognizing'),
    empty: t('pinView.ocrNoText'),
    error: t('ocr.operationFailed'),
    editError: t('pinView.reEditFailed'),
  };
}

export function applyHostPinLabels(method: string, params: Record<string, unknown>): void {
  if (method !== 'pinImage')
    return;
  const options = params.options as Record<string, unknown>;
  params.options = { ...options, labels: nativePinLabels() };
}
