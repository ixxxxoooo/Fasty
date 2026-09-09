// @author ixxxxoooo
// 类型聚合 re-export

export type { ClipboardCategory, ClipboardEntry } from './clipboard';

export type { BatteryInfo, DiskInfo } from './hardware';

export type {
  ActionItem,
  BackgroundConfig,
  BackgroundService,
  CmdMatcher,
  DetachConfig,
  Feature,
  FeatureCmd,
  MatchFile,
  PluginEnterAction,
  PluginInfo,
  PluginManifest,
  PluginSetting,
  SubInputChangeDetail,
  ToolResult,
  WindowMatch,
} from './plugin';

export type { ActiveWindowInfo, ContentMatchResult, FileResult, MainPushResult, SearchItem } from './search';

export type { PluginShortcut, SettingItem } from './settings';

export type { DownloadProgress, SseEvent, StreamCommandEvent, WsMessage } from './streaming';

export type {
  BrowserOptions,
  ColorPickResult,
  CommandResult,
  CursorPosition,
  DialogFilter,
  DirEntry,
  DisplayInfo,
  FileMetadataInfo,
  HttpRequestOptions,
  HttpResponse,
  ImageInfo,
  OcrBlock,
  OcrResult,
  OpenDialogOptions,
  PlatformInfo,
  PluginDataItem,
  SaveDialogOptions,
  TtsVoice,
  UbrowserOptions,
  WindowTypeInfo,
} from './system-api';
