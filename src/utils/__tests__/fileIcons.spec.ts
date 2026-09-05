// @author ygw
// 文件图标识别单元测试
import { describe, it, expect } from 'vitest';
import {
  getFileExtension,
  getFileIconInfo,
  getFileIcon,
} from '../fileIcons';
import {
  Folder,
  FileCode,
  FileText,
  FileImage,
  FileAudio,
  FileVideo,
  FileArchive,
  FileSpreadsheet,
  FileJson,
  FileTerminal,
  FileDigit,
  Database,
  File,
} from 'lucide-vue-next';

describe('fileIcons', () => {
  describe('getFileExtension', () => {
    it('正确提取简单文件名扩展名', () => {
      expect(getFileExtension('index.ts')).toBe('ts');
      expect(getFileExtension('main.py')).toBe('py');
      expect(getFileExtension('style.css')).toBe('css');
    });

    it('正确提取多点文件名扩展名', () => {
      expect(getFileExtension('archive.tar.gz')).toBe('gz');
      expect(getFileExtension('test.spec.ts')).toBe('ts');
    });

    it('正确处理完整路径中的扩展名', () => {
      expect(getFileExtension('/Users/test/projects/Fasty/README.md')).toBe('md');
      expect(getFileExtension('C:\\Users\\test\\Documents\\data.xlsx')).toBe('xlsx');
    });

    it('大写扩展名转为小写', () => {
      expect(getFileExtension('IMAGE.PNG')).toBe('png');
      expect(getFileExtension('document.PDF')).toBe('pdf');
    });

    it('无扩展名或点开头隐藏文件处理', () => {
      expect(getFileExtension('')).toBe('');
      expect(getFileExtension('Makefile')).toBe('');
      expect(getFileExtension('.gitignore')).toBe('');
      expect(getFileExtension('/path/to/.env')).toBe('');
      expect(getFileExtension('file.')).toBe('');
    });
  });

  describe('getFileIconInfo', () => {
    it('识别文件夹类型', () => {
      const info = getFileIconInfo('Documents', 'folder');
      expect(info.icon).toBe(Folder);
      expect(info.category).toBe('folder');
      expect(info.colorClass).toBe('file-icon-folder');
    });

    it('识别代码文件', () => {
      const tsInfo = getFileIconInfo('app.ts');
      expect(tsInfo.icon).toBe(FileCode);
      expect(tsInfo.category).toBe('code');
      expect(tsInfo.colorClass).toBe('file-icon-code');

      const vueInfo = getFileIconInfo('Component.vue');
      expect(vueInfo.icon).toBe(FileCode);
      expect(vueInfo.category).toBe('code');

      const rsInfo = getFileIconInfo('main.rs');
      expect(rsInfo.icon).toBe(FileCode);
    });

    it('识别 JSON 文件', () => {
      const info = getFileIconInfo('package.json');
      expect(info.icon).toBe(FileJson);
      expect(info.category).toBe('json');
      expect(info.colorClass).toBe('file-icon-json');
    });

    it('识别数据库文件', () => {
      const info = getFileIconInfo('schema.sql');
      expect(info.icon).toBe(Database);
      expect(info.category).toBe('database');
      expect(info.colorClass).toBe('file-icon-database');

      const dbInfo = getFileIconInfo('app.db');
      expect(dbInfo.icon).toBe(Database);
    });

    it('识别终端脚本', () => {
      const info = getFileIconInfo('deploy.sh');
      expect(info.icon).toBe(FileTerminal);
      expect(info.category).toBe('terminal');
      expect(info.colorClass).toBe('file-icon-terminal');
    });

    it('识别文档与文本', () => {
      const mdInfo = getFileIconInfo('README.md');
      expect(mdInfo.icon).toBe(FileText);
      expect(mdInfo.category).toBe('text');

      const pdfInfo = getFileIconInfo('manual.pdf');
      expect(pdfInfo.icon).toBe(FileText);

      const docInfo = getFileIconInfo('report.docx');
      expect(docInfo.icon).toBe(FileText);
    });

    it('识别图片文件', () => {
      const pngInfo = getFileIconInfo('avatar.png');
      expect(pngInfo.icon).toBe(FileImage);
      expect(pngInfo.category).toBe('image');
      expect(pngInfo.colorClass).toBe('file-icon-image');

      const svgInfo = getFileIconInfo('icon.svg');
      expect(svgInfo.icon).toBe(FileImage);
    });

    it('识别音频文件', () => {
      const mp3Info = getFileIconInfo('song.mp3');
      expect(mp3Info.icon).toBe(FileAudio);
      expect(mp3Info.category).toBe('audio');
      expect(mp3Info.colorClass).toBe('file-icon-audio');
    });

    it('识别视频文件', () => {
      const mp4Info = getFileIconInfo('movie.mp4');
      expect(mp4Info.icon).toBe(FileVideo);
      expect(mp4Info.category).toBe('video');
      expect(mp4Info.colorClass).toBe('file-icon-video');
    });

    it('识别压缩文件', () => {
      const zipInfo = getFileIconInfo('bundle.zip');
      expect(zipInfo.icon).toBe(FileArchive);
      expect(zipInfo.category).toBe('archive');
      expect(zipInfo.colorClass).toBe('file-icon-archive');

      const dmgInfo = getFileIconInfo('installer.dmg');
      expect(dmgInfo.icon).toBe(FileArchive);
    });

    it('识别表格文件', () => {
      const xlsxInfo = getFileIconInfo('finance.xlsx');
      expect(xlsxInfo.icon).toBe(FileSpreadsheet);
      expect(xlsxInfo.category).toBe('spreadsheet');
      expect(xlsxInfo.colorClass).toBe('file-icon-spreadsheet');

      const csvInfo = getFileIconInfo('users.csv');
      expect(csvInfo.icon).toBe(FileSpreadsheet);
    });

    it('识别二进制/可执行文件', () => {
      const exeInfo = getFileIconInfo('program.exe');
      expect(exeInfo.icon).toBe(FileDigit);
      expect(exeInfo.category).toBe('binary');
    });

    it('未识别扩展名回退到默认 File', () => {
      const unknownInfo = getFileIconInfo('data.xyz123');
      expect(unknownInfo.icon).toBe(File);
      expect(unknownInfo.category).toBe('default');
      expect(unknownInfo.colorClass).toBe('file-icon-default');
    });
  });

  describe('getFileIcon', () => {
    it('便捷方法返回对应的图标组件', () => {
      expect(getFileIcon('test.ts')).toBe(FileCode);
      expect(getFileIcon('test.png')).toBe(FileImage);
      expect(getFileIcon('folder', 'folder')).toBe(Folder);
    });
  });
});
