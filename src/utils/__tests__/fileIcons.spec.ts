// @author ixxxxoooo
// 文件图标识别单元测试 — 基于 VSCode 官方图标集
import { describe, it, expect } from 'vitest';
import {
  getFileExtension,
  getFileIcon,
  defaultFolderIcon,
  defaultFileIcon,
} from '../fileIcons';

import phpIcon from '@iconify-icons/vscode-icons/file-type-php';
import jsIcon from '@iconify-icons/vscode-icons/file-type-js-official';
import tsIcon from '@iconify-icons/vscode-icons/file-type-typescript-official';
import reactIcon from '@iconify-icons/vscode-icons/file-type-reactjs';
import vueIcon from '@iconify-icons/vscode-icons/file-type-vue';
import pythonIcon from '@iconify-icons/vscode-icons/file-type-python';
import rustIcon from '@iconify-icons/vscode-icons/file-type-rust';
import goIcon from '@iconify-icons/vscode-icons/file-type-go';
import javaIcon from '@iconify-icons/vscode-icons/file-type-java';
import cIcon from '@iconify-icons/vscode-icons/file-type-c';
import cppIcon from '@iconify-icons/vscode-icons/file-type-cpp';
import dockerIcon from '@iconify-icons/vscode-icons/file-type-docker';
import gitIcon from '@iconify-icons/vscode-icons/file-type-git';
import markdownIcon from '@iconify-icons/vscode-icons/file-type-markdown';
import pdfIcon from '@iconify-icons/vscode-icons/file-type-pdf2';
import jsonIcon from '@iconify-icons/vscode-icons/file-type-json-official';
import imageIcon from '@iconify-icons/vscode-icons/file-type-image';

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

  describe('getFileIcon', () => {
    it('识别文件夹类型', () => {
      expect(getFileIcon('Documents', 'folder')).toBe(defaultFolderIcon);
      expect(getFileIcon('/Users/test/folder', 'folder')).toBe(defaultFolderIcon);
    });

    it('识别专属编程语言图标 (PHP, JS, TS, Vue, Rust 等)', () => {
      // PHP 专属图标
      expect(getFileIcon('index.php')).toBe(phpIcon);
      expect(getFileIcon('api.phtml')).toBe(phpIcon);

      // JavaScript 专属图标
      expect(getFileIcon('app.js')).toBe(jsIcon);
      expect(getFileIcon('bundle.mjs')).toBe(jsIcon);

      // TypeScript 专属图标
      expect(getFileIcon('main.ts')).toBe(tsIcon);
      expect(getFileIcon('server.mts')).toBe(tsIcon);

      // React / JSX / TSX
      expect(getFileIcon('App.tsx')).toBe(reactIcon);
      expect(getFileIcon('Component.jsx')).toBe(reactIcon);

      // Vue 专属图标
      expect(getFileIcon('SearchResults.vue')).toBe(vueIcon);

      // Python 专属图标
      expect(getFileIcon('script.py')).toBe(pythonIcon);

      // Rust 专属图标
      expect(getFileIcon('main.rs')).toBe(rustIcon);

      // Go 专属图标
      expect(getFileIcon('server.go')).toBe(goIcon);

      // Java 专属图标
      expect(getFileIcon('App.java')).toBe(javaIcon);

      // C / C++ 专属图标
      expect(getFileIcon('main.c')).toBe(cIcon);
      expect(getFileIcon('engine.cpp')).toBe(cppIcon);
    });

    it('识别特殊文件名（Dockerfile, .gitignore 等）', () => {
      expect(getFileIcon('Dockerfile')).toBe(dockerIcon);
      expect(getFileIcon('dockerfile')).toBe(dockerIcon);
      expect(getFileIcon('/path/to/Dockerfile')).toBe(dockerIcon);
      expect(getFileIcon('.gitignore')).toBe(gitIcon);
      expect(getFileIcon('/project/.gitattributes')).toBe(gitIcon);
    });

    it('识别文档与数据配置', () => {
      expect(getFileIcon('README.md')).toBe(markdownIcon);
      expect(getFileIcon('contract.pdf')).toBe(pdfIcon);
      expect(getFileIcon('package.json')).toBe(jsonIcon);
      expect(getFileIcon('photo.png')).toBe(imageIcon);
    });

    it('未识别扩展名回退到默认文件图标', () => {
      expect(getFileIcon('data.unknown123')).toBe(defaultFileIcon);
      expect(getFileIcon('LICENSE')).toBe(defaultFileIcon);
      expect(getFileIcon('')).toBe(defaultFileIcon);
    });

    it('所有返回的图标都具备有效的 IconifyIcon 结构', () => {
      const icon = getFileIcon('test.php');
      expect(icon).toHaveProperty('body');
      expect(typeof icon.body).toBe('string');
      expect(icon.body.length).toBeGreaterThan(0);
    });
  });
});
