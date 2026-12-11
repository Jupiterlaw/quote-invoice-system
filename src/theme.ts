/**
 * Jupiter's Design — 品牌主題
 *
 * 在 Astryx neutral 主題之上，只覆寫 accent 色票，令整套元件（Button primary、
 * TextInput focus、Table hover、focus ring）自動換上品牌 Tiffany 藍。
 *
 * 品牌色 #81d8d0 太淺，白字只有 1.6:1，唔可以直接做按鈕底色。所以拆成三階：
 *   400  #81d8d0 → 裝飾（標誌、色帶、漸層），唔會做底色
 *   600  #3d9e96 → 可互動底色（按鈕），白字 3.2:1，符合 AA 大字／UI 3:1
 *   700  #2b7d77 → 可讀文字色（連結、強調），4.9:1 符合 AA 正文 4.5:1
 */

import {defineTheme} from '@astryxdesign/core/theme';
import {neutralTheme} from '@astryxdesign/theme-neutral/built';

export const jupiterTheme = defineTheme({
  name: 'jupiter',
  extends: neutralTheme,

  tokens: {
    // Warm Soft-Surface palette: one deep petrol accent on a warm paper canvas.
    '--color-accent': '#0e4a52',
    '--color-on-accent': '#fbf6ec',
    '--color-text-accent': '#0a3b42',
    '--color-icon-accent': '#0e4a52',
    '--color-accent-muted': '#dce7e4',

    '--color-background-body': '#efe7da',
    '--color-background-surface': '#f7f1e6',
    '--color-background-card': '#f7f1e6',
    '--color-background-muted': '#e7ddcc',

    '--color-text-primary': '#1c2b29',
    '--color-text-secondary': '#4a5450',

    '--color-border': '#d2c5b1',
    '--color-border-emphasized': '#c4b49c',

    '--color-success': '#2f6b4f',
    '--color-success-muted': '#e0ede3',
    '--color-on-success-muted': '#2f6b4f',
    '--color-warning': '#8a5f1e',
    '--color-warning-muted': '#f4ead7',
    '--color-on-warning-muted': '#8a5f1e',
    '--color-error': '#a63d33',
    '--color-error-muted': '#f3dfd8',
    '--color-on-error-muted': '#a63d33',

    '--color-shadow': 'rgba(84, 68, 46, 0.14)',

    '--radius-element': '0.5rem',
    '--radius-container': '1rem',
    '--radius-inner': '0.25rem',
  },
});
