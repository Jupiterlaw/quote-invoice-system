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
    // 主色（可互動）— 按鈕底色、focus ring、選中狀態
    // 注意：Astryx 用 light-dark()，需要 color-scheme 先會跟 html[data-theme] 轉，
    // 所以喺 index.css 用 [data-theme='dark'] 選擇器明確覆寫，唔靠 light-dark()。
    '--color-accent': '#2f7f78',
    '--color-on-accent': '#ffffff',
    '--color-text-accent': '#2b7d77',
    '--color-icon-accent': '#2f7f78',
    '--color-accent-muted': '#dff2f0',

    // 品牌裝飾色 — 只用於純裝飾（色帶、標誌底），唔用於文字或底色
    // （品牌色 token 定義喺 index.css，Astryx token 表唔接受自訂名）

    // 表面 — 帶輕微青調，令全部畫面同一色系
    '--color-background-body': '#f6f9f9',
    '--color-background-surface': '#ffffff',
    '--color-background-card': '#ffffff',
    '--color-background-muted': '#eef3f3',

    // 文字
    '--color-text-primary': '#14201f',
    '--color-text-secondary': '#4a5f5c',

    // 邊框
    '--color-border': '#dfe7e6',
    '--color-border-emphasized': '#c3d0ce',

    // 語意色
    '--color-success': '#14724f',
    '--color-success-muted': '#dff5e9',
    '--color-on-success-muted': '#14724f',
    '--color-warning': '#8a5a00',
    '--color-warning-muted': '#fdf1d8',
    '--color-on-warning-muted': '#8a5a00',
    '--color-error': '#a32b25',
    '--color-error-muted': '#fbe4e2',
    '--color-on-error-muted': '#a32b25',

    // 陰影 — 用青調唔用純黑
    '--color-shadow': 'rgba(20, 45, 42, 0.09)',

    // 圓角
    '--radius-element': '0.5rem',
    '--radius-container': '0.75rem',
    '--radius-inner': '0.375rem',
  },
});
