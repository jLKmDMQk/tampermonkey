// ==UserScript==
// @name         115 离线助手 (115 Offline Helper)
// @namespace    https://github.com/jLKmDMQk/tampermonkey
// @version      1.0.1
// @description  自动检测网页或手动粘贴的 magnet/ed2k 链接（支持多行批量），一键推送到 115 网盘离线下载，支持扫码登录、自动删除广告小文件与自动整理视频。
// @author       jLKmDMQk (ported from gangz1o/115-offline-helper)
// @license      LicenseRef-MITNC-1.0
// @homepageURL  https://github.com/jLKmDMQk/tampermonkey
// @supportURL   https://github.com/jLKmDMQk/tampermonkey/issues
// @downloadURL  https://raw.githubusercontent.com/jLKmDMQk/tampermonkey/main/115-offline-helper/115-offline-helper.user.js
// @updateURL    https://raw.githubusercontent.com/jLKmDMQk/tampermonkey/main/115-offline-helper/115-offline-helper.user.js
// @match        *://*/*
// @run-at       document-idle
// @noframes
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_addValueChangeListener
// @grant        GM_registerMenuCommand
// @grant        GM_unregisterMenuCommand
// @connect      115.com
// @connect      my.115.com
// @connect      webapi.115.com
// @connect      qrcodeapi.115.com
// @connect      passportapi.115.com
// ==/UserScript==

;(function () {
  'use strict';

  if (!document.documentElement || typeof HTMLElement === 'undefined' || !(document.documentElement instanceof HTMLElement)) {
    return;
  }
  if (window.__push115_tm_initialized) {
    return;
  }
  window.__push115_tm_initialized = true;

  // ========== Configuration & Storage ==========

  const CONFIG_KEYS = {
    COOKIE: 'push115_cookie',
    LOGIN_APP: 'push115_login_app',
    SAVE_PATH: 'push115_save_path',
    SAVE_PATH_CID: 'push115_save_path_cid',
    SAVE_PATH_LIST: 'push115_save_path_list',
    AUTO_DELETE_SMALL: 'push115_auto_delete_small',
    DELETE_SIZE_THRESHOLD: 'push115_delete_size_threshold',
    AUTO_ORGANIZE: 'push115_auto_organize',
    AUTO_DETECT: 'push115_auto_detect',
    SHOW_FLOATING_BTN: 'push115_show_floating_btn',
    FLOATING_BTN_BOTTOM: 'push115_floating_btn_bottom',
    I18N_LOCALE: 'push115_i18n_locale',
    THEME: 'push115_theme',
  };

  const DEFAULT_CONFIG = {
    [CONFIG_KEYS.COOKIE]: '',
    [CONFIG_KEYS.LOGIN_APP]: 'wechatmini',
    [CONFIG_KEYS.SAVE_PATH]: '',
    [CONFIG_KEYS.SAVE_PATH_CID]: '0',
    [CONFIG_KEYS.SAVE_PATH_LIST]: '',
    [CONFIG_KEYS.AUTO_DELETE_SMALL]: false,
    [CONFIG_KEYS.DELETE_SIZE_THRESHOLD]: 100,
    [CONFIG_KEYS.AUTO_ORGANIZE]: false,
    [CONFIG_KEYS.AUTO_DETECT]: true,
    [CONFIG_KEYS.SHOW_FLOATING_BTN]: false,
    [CONFIG_KEYS.FLOATING_BTN_BOTTOM]: 24,
    [CONFIG_KEYS.I18N_LOCALE]: 'zh-CN',
    [CONFIG_KEYS.THEME]: 'auto',
  };

  const MIN_DELETE_SIZE_MB = 1;
  const MAX_DELETE_SIZE_MB = 2048;
  const MAX_AUTO_COPY_TEXT_LEN = 512 * 1024;

  function clampDeleteThresholdMB(raw) {
    const num = Number(raw);
    if (!Number.isFinite(num)) return DEFAULT_CONFIG[CONFIG_KEYS.DELETE_SIZE_THRESHOLD];
    return Math.min(Math.max(MIN_DELETE_SIZE_MB, Math.round(num)), MAX_DELETE_SIZE_MB);
  }

  function isTrustedEvent(e) {
    return Boolean(e && e.isTrusted === true);
  }

  const configCache = {};

  function loadAllConfig() {
    for (const key of Object.values(CONFIG_KEYS)) {
      try {
        const val = typeof GM_getValue === 'function' ? GM_getValue(key, DEFAULT_CONFIG[key]) : DEFAULT_CONFIG[key];
        configCache[key] = val === undefined ? DEFAULT_CONFIG[key] : val;
      } catch (e) {
        configCache[key] = DEFAULT_CONFIG[key];
      }
    }
  }

  function getConfig(key) {
    return Object.prototype.hasOwnProperty.call(configCache, key) ? configCache[key] : DEFAULT_CONFIG[key];
  }

  function setConfig(key, value) {
    configCache[key] = value;
    try {
      if (key === CONFIG_KEYS.COOKIE && !value) {
        if (typeof GM_deleteValue === 'function') {
          GM_deleteValue(key);
        } else if (typeof GM_setValue === 'function') {
          GM_setValue(key, '');
        }
      } else if (typeof GM_setValue === 'function') {
        GM_setValue(key, value);
      }
    } catch (e) {
      console.error('[115-helper] 保存配置失败:', key, e);
    }
  }

  // ========== I18N ==========

  const LOGIN_APPS = [
    { value: 'web', zh: '115 (网页端)', en: '115 (Web)' },
    { value: 'ios', zh: '115 (iOS端)', en: '115 (iOS)' },
    { value: 'android', zh: '115 (Android端)', en: '115 (Android)' },
    { value: 'ipad', zh: '115 (iPad端)', en: '115 (iPad)' },
    { value: 'tv', zh: '115 (Android电视端)', en: '115 (Android TV)' },
    { value: 'qios', zh: '115管理 (iOS端)', en: '115 Admin (iOS)' },
    { value: 'qandroid', zh: '115管理 (Android端)', en: '115 Admin (Android)' },
    { value: 'wechatmini', zh: '115生活 (微信小程序)', en: '115 Life (WeChat Mini)' },
    { value: 'alipaymini', zh: '115生活 (支付宝小程序)', en: '115 Life (Alipay Mini)' },
  ];

  const I18N_STRINGS = {
    'zh-CN': {
      panel_title: '115 离线助手',
      tab_home: '主页',
      tab_settings: '设置',
      manual_push_label: '手动推送链接 (支持多行批量):',
      manual_push_placeholder: '粘贴 magnet:?xt=... 或 ed2k://|file|... 链接，每行一条或混合文本皆可',
      manual_push_btn: '推送到 115',
      manual_push_empty: '请先粘贴要推送的 magnet 或 ed2k 链接',
      manual_push_no_links: '未识别到有效的 magnet 或 ed2k 链接',
      detected_count_badge: '已识别 {n} 条链接',
      save_path_label: '默认保存目录:',
      cid_hint: '提示: 在“设置”页维护目录列表（每行：目录名:CID）',
      root_path_name: '根目录',
      auto_delete_label: '自动删除小文件',
      delete_size_label_pre: '删除小于',
      delete_size_label_post: 'MB 的文件',
      auto_organize_label: '自动整理视频文件',
      organize_hint: '自动将散落视频按文件名归类到对应文件夹',
      auth_mode_cookie: '当前凭据: 独立 Cookie ({app})',
      auth_mode_browser: '当前凭据: 浏览器 115 登录态',
      check_login_text: '检查状态',
      login_btn: '扫码登录',
      clear_cookie_btn: '清除已保存 Cookie',
      cookie_cleared: '已清除独立保存的 Cookie，将使用浏览器登录态',
      login_success: '115 账号已登录',
      login_fail: '未登录，请扫码登录或在当前浏览器登录 115.com',
      processing: '处理中...',
      settings_language_label: '语言 / Language',
      settings_theme_label: '主题 / Theme',
      theme_auto: '跟随系统',
      theme_light: '浅色',
      theme_dark: '深色',
      settings_save_dirs_label: '115 离线目录 (一行一个)',
      save_dirs_placeholder: '例如：98预处理:3280039214730565554',
      save_dirs_hint: '格式：目录名:CID，例如：电影:123456789（根目录 CID 为 0）',
      auto_detect_label: '自动识别链接',
      auto_detect_hint: '点击 magnet/ed2k 链接或复制包含链接的文本时弹出推送确认框',
      floating_btn_label: '显示右下角悬浮入口',
      floating_btn_hint: '开启后将在网页右下角显示小图标，可沿右侧上下拖动（默认关闭，推荐用油猴菜单）',
      floating_btn_title: '打开 115 离线助手',
      modal_title: '发现磁力/ED2K 链接',
      modal_batch_title: '发现 {n} 条离线链接',
      modal_detect: '检测到',
      modal_link_type: '链接',
      modal_batch_summary: '共识别到 {n} 条链接（已自动去重）',
      modal_path: '保存目录:',
      modal_path_hint: '可在弹窗中临时选择本次保存目录',
      modal_cancel: '取消',
      modal_confirm: '推送到 115',
      pushing: '推送中...',
      push_success: '推送成功！',
      push_batch_success: '成功推送 {n} 个任务！',
      push_batch_partial: '部分推送成功：成功 {ok} 个，失败 {fail} 个（{err}）',
      push_fail: '推送失败: ',
      need_login_error: '未登录 115 或 Cookie 已失效，请先扫码登录',
      qr_title: '115 扫码登录',
      qr_select_label: '请选择登录应用类型',
      qr_select_hint: '强烈建议选择非常用客户端（如微信/支付宝小程序），以免把常用客户端挤掉线',
      qr_start_btn: '开始扫码',
      qr_loading: '正在获取二维码...',
      qr_scan_wait: '请扫描二维码',
      qr_scanned: '已扫码，请在手机上确认',
      qr_exchanging: '登录成功！正在获取 Cookie...',
      qr_done: '登录完成',
      qr_expired: '二维码已过期，请重新打开扫码',
      qr_canceled: '已取消登录',
      qr_token_fail: '获取二维码 Token 失败',
      qr_status_fail: '获取二维码状态失败',
      qr_exchange_fail: '获取 Cookie 失败: ',
      qr_login_saved: '115 登录成功 ({app})，Cookie 已独立保存',
      qr_error_prefix: '发生错误: ',
      qr_tip_web: '请使用 115 App 扫码',
      qr_tip_ios: '请使用 115 App (iOS端) 扫码',
      qr_tip_android: '请使用 115 App (Android端) 扫码',
      qr_tip_ipad: '请使用 115 App (iPad端) 扫码',
      qr_tip_tv: '请使用 115 App (Android电视端) 扫码',
      qr_tip_qios: '请使用 115管理 App (iOS端) 扫码',
      qr_tip_qandroid: '请使用 115管理 App (Android端) 扫码',
      qr_tip_wechatmini: '请使用 微信 扫码 (115生活小程序)',
      qr_tip_alipaymini: '请使用 支付宝 扫码 (115生活小程序)',
      monitor_waiting_start: '已推送成功，正在等待离线任务完成，请勿关闭当前标签页...',
      monitor_waiting_queue: '正在等待任务进入列表（已等待 {min} 分钟）...',
      monitor_progress_single: '离线任务处理中（{percent}），请等待...',
      monitor_progress_batch: '正在等待离线任务完成（已完成 {done}/{total}）...',
      monitor_processing: '离线任务已完成，正在处理文件...',
      monitor_cleaning: '正在删除小文件，请稍候...',
      monitor_organizing: '正在按文件名整理视频，请稍候...',
      monitor_deleted_n: '删除 {n} 个小文件',
      monitor_organized_n: '整理 {n} 个视频',
      monitor_done_no_change: '处理完成，但未发现可移动的视频文件（可能仍在系统处理中）',
      monitor_no_dir: '未找到可处理目录，请稍后重试',
      monitor_retry_net: '网络波动，正在重试处理...',
      monitor_timeout_fallback: '监控超时，正在尝试按保存目录执行一次兜底处理...',
      monitor_timeout: '处理超时，建议稍后在 115 网页手动刷新后重试',
      monitor_skip_root_safety: '为防止误删或误整理网盘根目录文件，已跳过对根目录(CID=0)的自动清理；请在设置中指定专用离线目录',
      menu_open_panel: '📋 打开面板 / 手动推送',
      menu_qr_login: '📱 115 扫码登录',
      menu_settings: '⚙️ 脚本设置',
      menu_auto_detect_on: '🔍 自动识别链接: 已开启',
      menu_auto_detect_off: '🔍 自动识别链接: 已关闭',
      toast_auto_detect_on: '已开启自动识别链接',
      toast_auto_detect_off: '已关闭自动识别链接',
    },
    'en-US': {
      panel_title: '115 Offline Helper',
      tab_home: 'Home',
      tab_settings: 'Settings',
      manual_push_label: 'Manual Push (Multi-line supported):',
      manual_push_placeholder: 'Paste magnet:?xt=... or ed2k://|file|... links (one per line or mixed text)',
      manual_push_btn: 'Push to 115',
      manual_push_empty: 'Please paste magnet or ed2k links first',
      manual_push_no_links: 'No valid magnet or ed2k links found',
      detected_count_badge: '{n} link(s) detected',
      save_path_label: 'Default Save Directory:',
      cid_hint: 'Tip: Maintain directory list in Settings (Name:CID per line)',
      root_path_name: 'Root',
      auto_delete_label: 'Auto delete small files',
      delete_size_label_pre: 'Delete files <',
      delete_size_label_post: 'MB',
      auto_organize_label: 'Auto organize videos',
      organize_hint: 'Automatically organize loose videos into matching folders by filename',
      auth_mode_cookie: 'Auth: Isolated Cookie ({app})',
      auth_mode_browser: 'Auth: Browser 115 Session',
      check_login_text: 'Check Status',
      login_btn: 'QR Login',
      clear_cookie_btn: 'Clear Saved Cookie',
      cookie_cleared: 'Saved cookie cleared; falling back to browser session',
      login_success: '115 is logged in',
      login_fail: 'Not logged in, please QR login or sign in to 115.com',
      processing: 'Processing...',
      settings_language_label: 'Language',
      settings_theme_label: 'Theme',
      theme_auto: 'System',
      theme_light: 'Light',
      theme_dark: 'Dark',
      settings_save_dirs_label: '115 Offline Directories (One per line)',
      save_dirs_placeholder: 'e.g., Preprocess:3280039214730565554',
      save_dirs_hint: 'Format: Name:CID, e.g., Movies:123456789 (Root CID is 0)',
      auto_detect_label: 'Auto detect links',
      auto_detect_hint: 'Show push modal when clicking magnet/ed2k links or copying text with links',
      floating_btn_label: 'Show bottom-right floating button',
      floating_btn_hint: 'Shows a draggable icon at the bottom-right corner (off by default; Tampermonkey menu recommended)',
      floating_btn_title: 'Open 115 Offline Helper',
      modal_title: 'Magnet/ED2K Link Detected',
      modal_batch_title: '{n} Offline Links Detected',
      modal_detect: 'Detected',
      modal_link_type: 'Link',
      modal_batch_summary: '{n} unique link(s) detected',
      modal_path: 'Save Directory:',
      modal_path_hint: 'You can temporarily choose directory for this task',
      modal_cancel: 'Cancel',
      modal_confirm: 'Push to 115',
      pushing: 'Pushing...',
      push_success: 'Push success!',
      push_batch_success: 'Successfully pushed {n} tasks!',
      push_batch_partial: 'Partial success: {ok} succeeded, {fail} failed ({err})',
      push_fail: 'Push failed: ',
      need_login_error: 'Not logged in to 115 or cookie expired, please QR login first',
      qr_title: '115 QR Login',
      qr_select_label: 'Select client app type',
      qr_select_hint: 'Strongly recommend using an unused client (e.g. mini program) to avoid signing out your main app',
      qr_start_btn: 'Start QR Scan',
      qr_loading: 'Fetching QR code...',
      qr_scan_wait: 'Please scan the QR code',
      qr_scanned: 'Scanned, please confirm on your phone',
      qr_exchanging: 'Authorized! Saving cookie...',
      qr_done: 'Login complete',
      qr_expired: 'QR code expired, please try again',
      qr_canceled: 'Login canceled',
      qr_token_fail: 'Failed to get QR token',
      qr_status_fail: 'Failed to get QR status',
      qr_exchange_fail: 'Failed to get cookie: ',
      qr_login_saved: '115 login succeeded ({app}), cookie saved independently',
      qr_error_prefix: 'Error: ',
      qr_tip_web: 'Scan using 115 App',
      qr_tip_ios: 'Scan using 115 App (iOS)',
      qr_tip_android: 'Scan using 115 App (Android)',
      qr_tip_ipad: 'Scan using 115 App (iPad)',
      qr_tip_tv: 'Scan using 115 App (Android TV)',
      qr_tip_qios: 'Scan using 115 Admin App (iOS)',
      qr_tip_qandroid: 'Scan using 115 Admin App (Android)',
      qr_tip_wechatmini: 'Scan using WeChat (115 Life Mini Program)',
      qr_tip_alipaymini: 'Scan using Alipay (115 Life Mini Program)',
      monitor_waiting_start: 'Pushed! Waiting for offline task completion, keep this tab open...',
      monitor_waiting_queue: 'Waiting for task in queue ({min}m elapsed)...',
      monitor_progress_single: 'Offline task in progress ({percent})...',
      monitor_progress_batch: 'Waiting for offline tasks ({done}/{total} done)...',
      monitor_processing: 'Offline task completed, processing files...',
      monitor_cleaning: 'Deleting small files, please wait...',
      monitor_organizing: 'Organizing videos by filename, please wait...',
      monitor_deleted_n: 'Deleted {n} small file(s)',
      monitor_organized_n: 'Organized {n} video(s)',
      monitor_done_no_change: 'Finished, no movable video files found (115 may still be processing)',
      monitor_no_dir: 'No usable directory found, please try again later',
      monitor_retry_net: 'Network hiccup, retrying...',
      monitor_timeout_fallback: 'Monitor timed out, running fallback processing on save directory...',
      monitor_timeout: 'Processing timed out, please refresh 115 web and retry later',
      monitor_skip_root_safety: 'Skipped auto-cleanup on Root directory (CID=0) for safety; please configure a dedicated offline folder in Settings',
      menu_open_panel: '📋 Open Panel / Manual Push',
      menu_qr_login: '📱 115 QR Login',
      menu_settings: '⚙️ Settings',
      menu_auto_detect_on: '🔍 Auto Detect Links: ON',
      menu_auto_detect_off: '🔍 Auto Detect Links: OFF',
      toast_auto_detect_on: 'Auto link detection enabled',
      toast_auto_detect_off: 'Auto link detection disabled',
    },
  };

  function t(key, vars = null) {
    const locale = getConfig(CONFIG_KEYS.I18N_LOCALE) || 'zh-CN';
    const strings = I18N_STRINGS[locale] || I18N_STRINGS['zh-CN'];
    let text = strings[key] || I18N_STRINGS['zh-CN'][key] || key;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), () => String(v));
      }
    }
    return text;
  }

  // ========== Pure Utility Functions ==========

  const Push115PathUtils = (function () {
    function normalizeCid(value) {
      const cid = String(value ?? '').trim();
      return /^\d+$/.test(cid) ? cid : '';
    }

    function parsePathLine(line) {
      const raw = String(line || '').trim();
      if (!raw) return null;

      const idx = raw.lastIndexOf(':');
      if (idx === -1) {
        const cidOnly = normalizeCid(raw);
        if (!cidOnly) return null;
        return { name: '', cid: cidOnly };
      }

      const name = raw.slice(0, idx).trim();
      const cid = normalizeCid(raw.slice(idx + 1));
      if (!cid) return null;
      return { name, cid };
    }

    function parsePathList(rawText) {
      const lines = String(rawText || '').split('\n');
      const result = [];
      const seen = new Set();

      for (const line of lines) {
        const item = parsePathLine(line);
        if (!item) continue;
        if (seen.has(item.cid)) continue;
        seen.add(item.cid);
        result.push(item);
      }

      return result;
    }

    function formatPathLabel(item, rootLabel = '根目录') {
      if (!item || item.cid === '0') return rootLabel;
      if (item.name) return item.name;
      return `CID:${item.cid}`;
    }

    function buildPathOptions(rawList, rootLabel = '根目录') {
      const parsed = parsePathList(rawList);
      const hasRoot = parsed.some(item => item.cid === '0');
      return hasRoot ? parsed : [{ name: rootLabel, cid: '0' }, ...parsed];
    }

    function findPathByCid(rawList, cid) {
      const target = normalizeCid(cid) || '0';
      return buildPathOptions(rawList).find(item => item.cid === target) || null;
    }

    return {
      normalizeCid,
      parsePathList,
      buildPathOptions,
      findPathByCid,
      formatPathLabel,
    };
  })();

  function parseCookieString(rawCookie) {
    if (!rawCookie) return '';
    if (typeof rawCookie === 'string') {
      return rawCookie
        .split(';')
        .map(item => item.trim())
        .filter(Boolean)
        .join('; ');
    }
    if (typeof rawCookie === 'object') {
      const parts = [];
      for (const key of ['UID', 'CID', 'SEID', 'KID']) {
        if (rawCookie[key]) parts.push(`${key}=${String(rawCookie[key]).trim()}`);
      }
      return parts.join('; ');
    }
    return '';
  }

  function is115Host(url) {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:') return false;
      const hostname = parsed.hostname.toLowerCase();
      return hostname === '115.com' || hostname.endsWith('.115.com');
    } catch (e) {
      return false;
    }
  }

  function extractOfflineLinks(rawText) {
    const text = String(rawText || '');
    if (!text.trim()) return [];
    if (!/magnet:\?|ed2k:\/\/\|file\|/i.test(text)) return [];

    const matches = [];
    const magnetRegex = /magnet:\?(?=[^\s"'<>]*xt=urn:[a-z0-9]+:[a-z0-9]{32,})[^\s"'<>]+/gi;
    const ed2kRegex = /ed2k:\/\/\|file\|[^|\r\n]+\|\d+\|[0-9a-fA-F]{32}\|[^\r\n"'<>]*?\|\//gi;

    let m;
    while ((m = magnetRegex.exec(text)) !== null) {
      matches.push({ index: m.index, end: m.index + m[0].length, url: m[0], type: 'Magnet' });
    }
    while ((m = ed2kRegex.exec(text)) !== null) {
      matches.push({ index: m.index, end: m.index + m[0].length, url: m[0], type: 'ED2K' });
    }

    // Fallback: handle unusual ed2k://|file|... lines not matched by strict regex
    const lines = text.split('\n');
    let offset = 0;
    const ed2kFallbackRegex = /ed2k:\/\/\|file\|[^\r\n"'<>]*?\|\//gi;
    for (const rawLine of lines) {
      const lineLen = rawLine.length;
      const lineStart = offset;
      const lineEnd = lineStart + lineLen;
      if (/^ed2k:\/\/\|file\|/i.test(rawLine.trim())) {
        const hasLineMatch = matches.some(item => item.type === 'ED2K' && item.index >= lineStart && item.index <= lineEnd);
        if (!hasLineMatch) {
          ed2kFallbackRegex.lastIndex = 0;
          let fm;
          while ((fm = ed2kFallbackRegex.exec(rawLine)) !== null) {
            matches.push({
              index: lineStart + fm.index,
              end: lineStart + fm.index + fm[0].length,
              url: fm[0],
              type: 'ED2K',
            });
          }
        }
      }
      offset = lineEnd + 1;
    }

    matches.sort((a, b) => a.index - b.index);

    const seen = new Set();
    const result = [];
    for (const item of matches) {
      if (seen.has(item.url)) continue;
      seen.add(item.url);
      result.push({ url: item.url, type: item.type });
    }
    return result;
  }

  function getSelectedText() {
    const activeElement = document.activeElement;

    if (activeElement) {
      const tagName = activeElement.tagName;
      const inputType = (activeElement.type || 'text').toLowerCase();
      const canReadSelection =
        tagName === 'TEXTAREA' ||
        (tagName === 'INPUT' && ['text', 'search', 'url', 'email', 'tel'].includes(inputType));

      if (
        canReadSelection &&
        typeof activeElement.selectionStart === 'number' &&
        typeof activeElement.selectionEnd === 'number'
      ) {
        return activeElement.value.slice(activeElement.selectionStart, activeElement.selectionEnd).trim();
      }
    }

    return window.getSelection()?.toString().trim() || '';
  }

  const VIDEO_EXTENSIONS = [
    '.mp4',
    '.mkv',
    '.avi',
    '.wmv',
    '.mov',
    '.flv',
    '.rmvb',
    '.rm',
    '.ts',
    '.m2ts',
    '.webm',
    '.m4v',
    '.3gp',
    '.mpeg',
    '.mpg',
  ];

  function normalizeCode(value) {
    return (value || '')
      .toString()
      .toUpperCase()
      .replace(/\[[^\]]*\]/g, '')
      .replace(/【[^】]*】/g, '')
      .replace(/\([^\)]*\)/g, '')
      .replace(/[^A-Z0-9]+/g, '');
  }

  function extractVideoCode(rawName) {
    if (!rawName) return '';
    let name = rawName
      .toString()
      .replace(/\.[^.]+$/, '')
      .toUpperCase();

    name = name
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/【[^】]*】/g, ' ')
      .replace(/\([^\)]*\)/g, ' ')
      .replace(/[@_.]/g, '-');

    name = name.replace(/[^A-Z0-9-]/g, ' ');
    name = name.replace(/[\s-]+/g, '-');

    const fc2Match = name.match(/(FC2-(?:PPV-)?)(\d{5,7})/);
    if (fc2Match) return `${fc2Match[1]}${fc2Match[2]}`;

    const invalidPrefixes = [
      'FULL',
      'H264',
      'HEVC',
      'MP4',
      'AVI',
      'MKV',
      'WMV',
      'JPG',
      'PNG',
      'COM',
      'NET',
      'WWW',
      'JAV',
      'HD',
      'FHD',
      '1080P',
      '720P',
      '4K',
      'RESTORE',
      'UNCENSORED',
      'CHINESE',
      'ARCHIVE',
      'XXX',
    ];

    const regexGeneral = /\b([A-Z]{2,6})-(\d{2,5})(?:-([A-Z]))?\b/g;
    let match;
    while ((match = regexGeneral.exec(name)) !== null) {
      const prefix = match[1];
      if (!invalidPrefixes.includes(prefix)) {
        const suffix = match[3] ? `-${match[3]}` : '';
        return `${prefix}-${match[2]}${suffix}`;
      }
    }

    const compact = name.replace(/-/g, '');
    const fallbackMatch = compact.match(/([A-Z]{2,6})(\d{2,5})([A-Z])?$/);
    if (fallbackMatch && !invalidPrefixes.includes(fallbackMatch[1])) {
      const suffix = fallbackMatch[3] ? `-${fallbackMatch[3]}` : '';
      return `${fallbackMatch[1]}-${fallbackMatch[2]}${suffix}`;
    }

    return '';
  }

  const sleep = ms => new Promise(r => setTimeout(r, ms));

  // ========== 115 API Client ==========

  function gmRequest({
    url,
    method = 'GET',
    data = null,
    headers = {},
    responseType = 'text',
    useCookie = true,
    timeout = 30000,
  }) {
    return new Promise((resolve, reject) => {
      const reqHeaders = { ...headers };
      let bodyData = undefined;

      if (method === 'POST' && data !== null && data !== undefined) {
        if (typeof data === 'string') {
          bodyData = data;
        } else if (data instanceof URLSearchParams) {
          bodyData = data.toString();
        } else {
          const params = new URLSearchParams();
          for (const [key, val] of Object.entries(data)) {
            if (val !== undefined && val !== null) {
              params.append(key, String(val));
            }
          }
          bodyData = params.toString();
        }

        const hasContentType = Object.keys(reqHeaders).some(k => k.toLowerCase() === 'content-type');
        if (!hasContentType) {
          reqHeaders['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8';
        }
      }

      const options = {
        method,
        url,
        headers: reqHeaders,
        timeout,
        onload: response => {
          if (responseType === 'blob') {
            resolve({
              status: response.status,
              statusText: response.statusText,
              data: response.response,
            });
            return;
          }

          const rawText = typeof response.responseText === 'string' ? response.responseText : '';
          let parsed;
          try {
            parsed = JSON.parse(rawText);
          } catch (e) {
            parsed = undefined;
          }

          resolve({
            status: response.status,
            statusText: response.statusText,
            data: parsed !== undefined ? parsed : rawText,
            rawText,
          });
        },
        onerror: error => {
          const msg = error?.error || error?.statusText || 'Network error';
          reject(new Error(msg));
        },
        ontimeout: () => {
          reject(new Error('Request timed out'));
        },
      };

      if (bodyData !== undefined) {
        options.data = bodyData;
      }

      if (responseType && responseType !== 'text') {
        options.responseType = responseType;
      }

      if (useCookie && is115Host(url)) {
        const savedCookie = parseCookieString(getConfig(CONFIG_KEYS.COOKIE));
        if (savedCookie) {
          options.anonymous = true;
          const isViolentmonkey = typeof GM_info !== 'undefined' && GM_info?.scriptHandler === 'Violentmonkey';
          if (isViolentmonkey) {
            reqHeaders['Cookie'] = savedCookie;
          } else {
            options.cookie = savedCookie;
          }
        } else {
          options.anonymous = false;
        }
      } else if (!useCookie) {
        options.anonymous = true;
      }

      GM_xmlhttpRequest(options);
    });
  }

  const api115 = {
    async checkLogin() {
      const res = await gmRequest({
        url: 'https://my.115.com/?ct=guide&ac=status',
        method: 'GET',
      });
      return Boolean(res.data && res.data.state === true);
    },

    async getUid() {
      const navRes = await gmRequest({
        url: 'https://my.115.com/?ct=ajax&ac=nav',
        method: 'GET',
      });
      let uid = navRes.data?.data?.user_id;
      if (!uid) {
        const aqRes = await gmRequest({
          url: 'https://my.115.com/?ct=ajax&ac=get_user_aq',
          method: 'GET',
        });
        uid = aqRes.data?.data?.uid;
      }
      if (!uid) {
        throw new Error(t('need_login_error'));
      }
      return uid;
    },

    async getSignAndTime() {
      const tokenRes = await gmRequest({
        url: 'https://115.com/?ct=offline&ac=space',
        method: 'GET',
      });
      const sign = tokenRes.data?.sign;
      const time = tokenRes.data?.time;
      if (!sign || !time) {
        throw new Error(t('need_login_error'));
      }
      return { sign, time };
    },

    async addOfflineTasks(urls, savePathCid = '0') {
      if (!Array.isArray(urls) || urls.length === 0) {
        throw new Error(t('manual_push_no_links'));
      }

      const targetCid = Push115PathUtils.normalizeCid(savePathCid) || '0';
      const uid = await this.getUid();
      const { sign, time } = await this.getSignAndTime();

      const succeeded = [];
      const failed = [];

      if (urls.length === 1) {
        const targetUrl = urls[0];
        const res = await gmRequest({
          url: 'https://115.com/web/lixian/?ct=lixian&ac=add_task_url',
          method: 'POST',
          data: {
            url: targetUrl,
            uid,
            sign,
            time,
            wp_path_id: targetCid,
            savepath: '',
          },
        });

        if (res.data && res.data.state) {
          succeeded.push({
            url: targetUrl,
            id: res.data.info_hash || res.data.name || targetUrl,
            name: res.data.name || '',
          });
        } else {
          failed.push({
            url: targetUrl,
            error: res.data?.error_msg || 'Unknown error',
          });
        }

        return { total: 1, succeeded, failed };
      }

      const CHUNK_SIZE = 50;
      for (let offset = 0; offset < urls.length; offset += CHUNK_SIZE) {
        if (offset > 0) {
          await sleep(500);
        }

        const chunk = urls.slice(offset, offset + CHUNK_SIZE);
        const payload = {
          uid,
          sign,
          time,
          wp_path_id: targetCid,
          savepath: '',
        };
        chunk.forEach((u, idx) => {
          payload[`url[${idx}]`] = u;
        });

        const res = await gmRequest({
          url: 'https://115.com/web/lixian/?ct=lixian&ac=add_task_urls',
          method: 'POST',
          data: payload,
        });

        if (res.data && res.data.state === true && Array.isArray(res.data.result)) {
          chunk.forEach((u, idx) => {
            const item = res.data.result[idx] || {};
            if (item.state === true) {
              succeeded.push({
                url: item.url || u,
                id: item.info_hash || item.name || u,
                name: item.name || '',
              });
            } else {
              failed.push({
                url: item.url || u,
                error: item.error_msg || res.data?.error_msg || 'Unknown error',
              });
            }
          });
        } else if (res.data && res.data.state === true) {
          chunk.forEach(u => {
            succeeded.push({ url: u, id: u, name: '' });
          });
        } else {
          const errMsg = res.data?.error_msg || 'Unknown error';
          chunk.forEach(u => {
            failed.push({ url: u, error: errMsg });
          });
        }
      }

      return { total: urls.length, succeeded, failed };
    },

    async getOfflineTasks() {
      const res = await gmRequest({
        url: 'https://115.com/web/lixian/?ct=lixian&ac=task_lists',
        method: 'GET',
      });
      if (res.data?.state) {
        return res.data.tasks || [];
      }
      throw new Error('获取任务列表失败');
    },

    async getFileList(cid = '0') {
      const safeCid = Push115PathUtils.normalizeCid(cid) || '0';
      const res = await gmRequest({
        url: `https://webapi.115.com/files?aid=1&cid=${encodeURIComponent(safeCid)}&o=user_ptime&asc=0&offset=0&show_dir=1&limit=500&snap=0&natsort=1`,
        method: 'GET',
      });
      return res.data;
    },

    async createFolder(parentCid, folderName) {
      const res = await gmRequest({
        url: 'https://webapi.115.com/files/add',
        method: 'POST',
        data: { pid: parentCid, cname: folderName },
      });
      return res.data;
    },

    async moveFile(fid, targetCid) {
      const res = await gmRequest({
        url: 'https://webapi.115.com/files/move',
        method: 'POST',
        data: { pid: targetCid, fid, move_proid: '' },
      });
      return res.data;
    },

    async renameFile(fid, newName) {
      const res = await gmRequest({
        url: 'https://webapi.115.com/files/edit',
        method: 'POST',
        data: { fid, name: newName },
      });
      return res.data;
    },

    async deleteFiles(fids) {
      const ids = Array.isArray(fids) ? fids : [fids];
      const params = new URLSearchParams();
      ids.forEach((fid, index) => {
        params.append(`fid[${index}]`, fid);
      });
      params.append('ignore_warn', '1');

      const res = await gmRequest({
        url: 'https://webapi.115.com/rb/delete',
        method: 'POST',
        data: params.toString(),
      });
      return res.data;
    },

    async getQrToken() {
      const res = await gmRequest({
        url: 'https://qrcodeapi.115.com/api/1.0/web/1.0/token/',
        method: 'GET',
        useCookie: false,
      });
      return res.data;
    },

    async getQrImageBlob(uid) {
      const res = await gmRequest({
        url: `https://qrcodeapi.115.com/api/1.0/web/1.0/qrcode?uid=${encodeURIComponent(uid)}&_=${Date.now()}`,
        method: 'GET',
        responseType: 'blob',
        useCookie: false,
      });
      return res.data;
    },

    async getQrStatus(uid, time, sign) {
      const res = await gmRequest({
        url: `https://qrcodeapi.115.com/get/status/?uid=${encodeURIComponent(uid)}&time=${encodeURIComponent(time)}&sign=${encodeURIComponent(sign)}&_=${Date.now()}`,
        method: 'GET',
        useCookie: false,
      });
      return res.data;
    },

    async loginWithQr(uid, app) {
      const res = await gmRequest({
        url: `https://passportapi.115.com/app/1.0/${encodeURIComponent(app)}/1.0/login/qrcode/`,
        method: 'POST',
        data: { account: uid, app },
        useCookie: false,
      });
      return res.data;
    },
  };

  // ========== Post-Push Cleanup & Video Organization ==========

  async function cleanSmallFiles(cid, thresholdMB) {
    const safeCid = Push115PathUtils.normalizeCid(cid);
    if (!safeCid || safeCid === '0') return 0;

    const safeThresholdMB = clampDeleteThresholdMB(thresholdMB);
    const thresholdBytes = safeThresholdMB * 1024 * 1024;
    const allSmallFiles = [];

    const scanFolder = async (folderId, depth = 0) => {
      if (depth > 3) return;
      const fileList = await api115.getFileList(folderId);
      if (!fileList?.data || !Array.isArray(fileList.data)) return;

      for (const item of fileList.data) {
        if (!item.sha) {
          const folderCid = item.cid || item.fid;
          if (folderCid && folderCid !== folderId) {
            await scanFolder(folderCid, depth + 1);
          }
          continue;
        }

        const fileSize = item.size || item.s || 0;
        if (fileSize > 0 && fileSize < thresholdBytes) {
          allSmallFiles.push({ fid: item.fid, name: item.n || item.name });
        }
      }
    };

    await scanFolder(safeCid);

    if (allSmallFiles.length > 0) {
      const fileIds = allSmallFiles.map(f => f.fid);
      await api115.deleteFiles(fileIds);
    }
    return allSmallFiles.length;
  }

  async function organizeVideos(cid, currentFolderName = '') {
    const maxPasses = 8;
    let organizedCount = 0;

    for (let pass = 0; pass < maxPasses; pass++) {
      const fileList = await api115.getFileList(cid);
      if (!fileList?.data || !Array.isArray(fileList.data)) break;

      const videoFiles = fileList.data.filter(f => {
        if (!f.sha) return false;
        const name = (f.n || f.name || '').toLowerCase();
        return VIDEO_EXTENSIONS.some(ext => name.endsWith(ext));
      });

      if (videoFiles.length === 0) break;
      let movedInPass = 0;
      let moveFailedInPass = 0;

      for (const video of videoFiles) {
        try {
          const fileName = video.n || video.name;
          const extMatch = fileName.match(/\.[^.]+$/);
          const ext = extMatch ? extMatch[0] : '';
          const code = extractVideoCode(fileName);
          const folderName = code || fileName.replace(/\.[^.]+$/, '').toUpperCase();
          const currentNameNormalized = normalizeCode(currentFolderName);
          const folderNameNormalized = normalizeCode(folderName);
          const shouldSkipFolder =
            currentNameNormalized &&
            folderNameNormalized &&
            (currentNameNormalized === folderNameNormalized ||
              currentNameNormalized.includes(folderNameNormalized) ||
              folderNameNormalized.includes(currentNameNormalized));

          let canRename = false;
          let targetCid;
          if (shouldSkipFolder) {
            canRename = true;
          } else {
            const existingFolder = fileList.data.find(
              f => !f.sha && (f.n || f.name || '').toUpperCase() === folderName,
            );
            if (existingFolder) {
              targetCid = existingFolder.cid || existingFolder.fid;
            } else {
              const createRes = await api115.createFolder(cid, folderName);
              if (createRes?.cid || createRes?.file_id) {
                targetCid = createRes.cid || createRes.file_id;
              } else {
                const updatedList = await api115.getFileList(cid);
                const folder = updatedList?.data?.find(
                  f => !f.sha && (f.n || f.name || '').toUpperCase() === folderName,
                );
                targetCid = folder ? folder.cid || folder.fid : '';
              }
            }
            if (targetCid) {
              const moveResult = await api115.moveFile(video.fid, targetCid);
              if (moveResult?.state === true) {
                organizedCount++;
                movedInPass++;
                canRename = true;
              } else {
                moveFailedInPass++;
                console.log('[115-helper] 移动失败，稍后重试:', fileName, moveResult);
              }
            }
          }

          if (code && canRename) {
            const newName = `${code}${ext}`;
            if (newName !== fileName) {
              await api115.renameFile(video.fid, newName);
            }
          }

          await sleep(500);
        } catch (err) {
          console.error('[115-helper] 整理视频失败:', err);
        }
      }

      if (movedInPass > 0) continue;
      if (moveFailedInPass === 0) break;
      await sleep(15000);
    }
    return organizedCount;
  }

  async function monitorTasksAndOrganize(tasksMetaList, savePathCid) {
    if (!Array.isArray(tasksMetaList) || tasksMetaList.length === 0) return;

    const safeSavePathCid = Push115PathUtils.normalizeCid(savePathCid) || '0';

    const entries = tasksMetaList.map(meta => ({
      id: meta?.id || '',
      name: meta?.name || '',
      fileCid: '',
      done: false,
      failed: false,
      errorMsg: '',
    }));

    const maxRetries = 120;
    let retries = 0;
    const stickyToken = ui.showStickyToast('info', t('monitor_waiting_start'));

    const resolveTaskFolderCid = async entry => {
      if (entry.fileCid) return entry.fileCid;
      if (!entry.name) return '';

      const list = await api115.getFileList(safeSavePathCid);
      if (!list?.data || !Array.isArray(list.data)) return '';

      const normalize = v => (v || '').toString().trim().toLowerCase();
      const taskNameNorm = normalize(entry.name);
      const folders = list.data.filter(item => !item.sha);

      const exact = folders.find(item => normalize(item.n || item.name) === taskNameNorm);
      if (exact) return exact.cid || exact.fid;

      const fuzzy = folders.find(item => normalize(item.n || item.name).includes(taskNameNorm));
      if (fuzzy) return fuzzy.cid || fuzzy.fid;

      return '';
    };

    const ensureUsableCid = async candidateCid => {
      if (!candidateCid) return '';
      try {
        const list = await api115.getFileList(candidateCid);
        if (list?.data && Array.isArray(list.data)) return candidateCid;
      } catch (e) {
        console.log('[115-helper] 目录不可用，准备回退:', candidateCid, e?.message || e);
      }
      return '';
    };

    const processTargetMap = async targetMap => {
      const autoDelete = Boolean(getConfig(CONFIG_KEYS.AUTO_DELETE_SMALL));
      const autoOrganize = Boolean(getConfig(CONFIG_KEYS.AUTO_ORGANIZE));
      let totalDeleted = 0;
      let totalOrganized = 0;

      for (const [targetCid, currentFolderName] of targetMap.entries()) {
        if (autoDelete) {
          ui.updateStickyToast(stickyToken, 'info', t('monitor_cleaning'));
          const threshold = clampDeleteThresholdMB(getConfig(CONFIG_KEYS.DELETE_SIZE_THRESHOLD));
          totalDeleted += await cleanSmallFiles(targetCid, threshold);
        }
        if (autoOrganize) {
          ui.updateStickyToast(stickyToken, 'info', t('monitor_organizing'));
          totalOrganized += await organizeVideos(targetCid, currentFolderName);
        }
      }

      ui.hideStickyToast(stickyToken);
      const messages = [];
      if (totalDeleted > 0) messages.push(t('monitor_deleted_n', { n: totalDeleted }));
      if (totalOrganized > 0) messages.push(t('monitor_organized_n', { n: totalOrganized }));

      if (messages.length > 0) {
        ui.showToast('success', messages.join('，'), 6000);
      } else {
        ui.showToast('warning', t('monitor_done_no_change'), 7000);
      }
    };

    while (retries < maxRetries) {
      try {
        await sleep(10000);
        const tasks = await api115.getOfflineTasks();

        let lastMatchedTask = null;
        let matchedCount = 0;

        for (const entry of entries) {
          if (entry.done || entry.failed) continue;
          const task = tasks.find(
            item =>
              (entry.id && (item.info_hash === entry.id || item.name === entry.id)) ||
              (entry.name && item.name === entry.name),
          );
          if (!task) continue;

          matchedCount++;
          lastMatchedTask = task;

          if (!entry.name && task.name) entry.name = task.name;
          if (!entry.fileCid) {
            entry.fileCid = task.file_id || task.fileId || task.dir_id || task.dirId || task.wppath_id || '';
          }

          const isCompleted = task.status === 2 || task.percentDone === 100 || task.state === 1;
          if (isCompleted) {
            entry.done = true;
          } else if (task.status === -1 || task.state === 2) {
            entry.failed = true;
            entry.errorMsg = task.error_msg || 'Unknown error';
          }
        }

        const doneEntries = entries.filter(e => e.done);
        const failedEntries = entries.filter(e => e.failed);
        const allSettled = entries.every(e => e.done || e.failed);

        if (allSettled) {
          if (doneEntries.length === 0) {
            ui.hideStickyToast(stickyToken);
            ui.showToast('error', t('push_fail') + (failedEntries[0]?.errorMsg || 'Unknown error'));
            return;
          }
          break;
        }

        if (entries.length === 1) {
          if (matchedCount === 0) {
            if (retries % 3 === 0) {
              ui.updateStickyToast(stickyToken, 'info', t('monitor_waiting_queue', { min: Math.floor((retries * 10) / 60) }));
            }
          } else if (retries % 2 === 0 && lastMatchedTask) {
            const percent = typeof lastMatchedTask.percentDone === 'number' ? `${lastMatchedTask.percentDone}%` : t('processing');
            ui.updateStickyToast(stickyToken, 'info', t('monitor_progress_single', { percent }));
          }
        } else if (retries % 2 === 0) {
          ui.updateStickyToast(
            stickyToken,
            'info',
            t('monitor_progress_batch', { done: doneEntries.length, total: entries.length }),
          );
        }

        retries++;
      } catch (err) {
        console.error('[115-helper] Monitor error:', err);
        if (retries % 3 === 0) {
          ui.updateStickyToast(stickyToken, 'warning', t('monitor_retry_net'));
        }
        retries++;
      }
    }

    const completedEntries = entries.filter(e => e.done);
    if (completedEntries.length > 0) {
      ui.updateStickyToast(stickyToken, 'info', t('monitor_processing'));
      const usableSaveCid = safeSavePathCid !== '0' ? await ensureUsableCid(safeSavePathCid) : '';
      const targetMap = new Map();

      for (const entry of completedEntries) {
        const taskFolderCid = await ensureUsableCid(entry.fileCid || (await resolveTaskFolderCid(entry)));
        if (taskFolderCid && taskFolderCid !== '0') {
          if (!targetMap.has(taskFolderCid)) {
            targetMap.set(taskFolderCid, entry.name || '');
          }
        } else if (usableSaveCid && usableSaveCid !== '0' && !targetMap.has(usableSaveCid)) {
          targetMap.set(usableSaveCid, '');
        }
      }

      if (targetMap.size === 0) {
        ui.hideStickyToast(stickyToken);
        if (safeSavePathCid === '0') {
          ui.showToast('warning', t('monitor_skip_root_safety'), 7000);
        } else {
          ui.showToast('error', t('monitor_no_dir'), 7000);
        }
        return;
      }

      await processTargetMap(targetMap);
      return;
    }

    // Timeout fallback
    if (safeSavePathCid === '0') {
      ui.hideStickyToast(stickyToken);
      ui.showToast('warning', t('monitor_skip_root_safety'), 7000);
      return;
    }

    try {
      ui.updateStickyToast(stickyToken, 'warning', t('monitor_timeout_fallback'));
      const fallbackCid = await ensureUsableCid(safeSavePathCid);
      if (fallbackCid && fallbackCid !== '0') {
        await processTargetMap(new Map([[fallbackCid, '']]));
        return;
      }
    } catch (e) {
      console.error('[115-helper] 兜底处理失败:', e);
    }

    ui.hideStickyToast(stickyToken);
    ui.showToast('error', t('monitor_timeout'), 8000);
  }

  // ========== DOM & SVG Helpers (Safe DOM APIs only, CSP & Trusted-Types safe) ==========

  function el(tag, props = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null) continue;
      if (k === 'className') {
        node.className = v;
      } else if (k === 'textContent') {
        node.textContent = v;
      } else if (k === 'style' && typeof v === 'object') {
        Object.assign(node.style, v);
      } else if (k === 'dataset' && typeof v === 'object') {
        for (const [dk, dv] of Object.entries(v)) {
          node.dataset[dk] = dv;
        }
      } else if (k === 'value' || k === 'checked' || k === 'selected' || k === 'disabled') {
        node[k] = v;
      } else if (k in node && k !== 'list' && k !== 'type' && typeof v !== 'string') {
        node[k] = v;
      } else {
        node.setAttribute(k, String(v));
      }
    }
    const list = Array.isArray(children) ? children : [children];
    for (const child of list) {
      if (child === undefined || child === null || child === false) continue;
      node.appendChild(typeof child === 'string' || typeof child === 'number' ? document.createTextNode(String(child)) : child);
    }
    return node;
  }

  function createSvgIcon(viewBox, shapes, size = 18) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', viewBox);
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');
    for (const shape of shapes) {
      const node = document.createElementNS(ns, shape.tag);
      for (const [attr, val] of Object.entries(shape.attrs)) {
        node.setAttribute(attr, String(val));
      }
      svg.appendChild(node);
    }
    return svg;
  }

  function createLogoIcon(size = 24) {
    return createSvgIcon(
      '0 0 24 24',
      [
        { tag: 'rect', attrs: { x: 2, y: 2, width: 20, height: 20, rx: 6, fill: '#007AFF' } },
        { tag: 'path', attrs: { d: 'M12 6.5V14.5M12 14.5L8.75 11.25M12 14.5L15.25 11.25', stroke: '#fff', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } },
        { tag: 'path', attrs: { d: 'M7.5 17.5H16.5', stroke: '#fff', 'stroke-width': 2, 'stroke-linecap': 'round' } },
      ],
      size,
    );
  }

  function createCheckIcon(size = 15) {
    return createSvgIcon(
      '0 0 24 24',
      [
        { tag: 'circle', attrs: { cx: 12, cy: 12, r: 9, stroke: 'currentColor', 'stroke-width': 2 } },
        { tag: 'path', attrs: { d: 'M8.5 12.2L10.8 14.5L15.8 9.5', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } },
      ],
      size,
    );
  }

  function createQrIcon(size = 15) {
    return createSvgIcon(
      '0 0 24 24',
      [
        { tag: 'rect', attrs: { x: 3.5, y: 3.5, width: 7, height: 7, rx: 1, stroke: 'currentColor', 'stroke-width': 2 } },
        { tag: 'rect', attrs: { x: 13.5, y: 3.5, width: 7, height: 7, rx: 1, stroke: 'currentColor', 'stroke-width': 2 } },
        { tag: 'rect', attrs: { x: 3.5, y: 13.5, width: 7, height: 7, rx: 1, stroke: 'currentColor', 'stroke-width': 2 } },
        { tag: 'path', attrs: { d: 'M14 14H17V17H14V14ZM18 14H20.5V16.5M14 20.5H17.5M18.5 18.5H20.5V20.5', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round' } },
      ],
      size,
    );
  }

  // ========== Shadow DOM UI Manager ==========

  const SHADOW_CSS = `
    :host {
      all: initial;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    }
    .push115-root {
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      color: #1d1d1f;
      font-size: 13px;
      line-height: 1.45;
      --bg-surface: #ffffff;
      --bg-header: rgba(255, 255, 255, 0.92);
      --bg-subtle: #f5f5f7;
      --bg-input: #ffffff;
      --text-primary: #1d1d1f;
      --text-secondary: #86868b;
      --border-color: rgba(0, 0, 0, 0.08);
      --border-input: rgba(0, 0, 0, 0.14);
      --accent: #007AFF;
      --accent-hover: #0066d6;
      --accent-soft: rgba(0, 122, 255, 0.1);
      --accent-soft-hover: rgba(0, 122, 255, 0.16);
      --shadow-modal: 0 20px 60px rgba(0, 0, 0, 0.24);
    }
    .push115-root.dark-theme {
      color: #e5e5e7;
      --bg-surface: #1e1e1e;
      --bg-header: #252527;
      --bg-subtle: #2a2a2d;
      --bg-input: #2c2c2e;
      --text-primary: #f5f5f7;
      --text-secondary: #98989d;
      --border-color: rgba(255, 255, 255, 0.1);
      --border-input: rgba(255, 255, 255, 0.15);
      --accent: #0A84FF;
      --accent-hover: #2494ff;
      --accent-soft: rgba(10, 132, 255, 0.18);
      --accent-soft-hover: rgba(10, 132, 255, 0.26);
      --shadow-modal: 0 24px 64px rgba(0, 0, 0, 0.55);
    }
    .push115-root * {
      box-sizing: border-box;
    }

    /* Toasts */
    .push115-toast {
      position: fixed;
      top: 16px;
      right: 16px;
      padding: 11px 16px;
      border-radius: 10px;
      font-size: 13px;
      font-weight: 500;
      z-index: 2147483647;
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.18);
      max-width: 400px;
      line-height: 1.45;
      color: #fff;
      display: flex;
      align-items: center;
      gap: 9px;
      animation: push115SlideIn 0.2s ease;
    }
    .push115-toast.success { background: #34c759; }
    .push115-toast.error { background: #ff3b30; }
    .push115-toast.info { background: #0a84ff; }
    .push115-toast.warning { background: #ff9f0a; }
    .push115-toast-spinner {
      width: 14px;
      height: 14px;
      border-radius: 50%;
      border: 2px solid rgba(255, 255, 255, 0.35);
      border-top-color: #fff;
      animation: push115Spin 0.8s linear infinite;
      flex: 0 0 auto;
    }
    .push115-toast-close {
      margin-left: 6px;
      background: rgba(255, 255, 255, 0.2);
      border: none;
      color: #fff;
      width: 20px;
      height: 20px;
      border-radius: 50%;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 13px;
      line-height: 1;
      flex: 0 0 auto;
      padding: 0;
    }
    .push115-toast-close:hover {
      background: rgba(255, 255, 255, 0.32);
    }

    /* Overlay & Modal */
    .push115-overlay {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.45);
      backdrop-filter: blur(5px);
      -webkit-backdrop-filter: blur(5px);
      z-index: 2147483646;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
      animation: push115Fade 0.18s ease;
    }
    .push115-overlay.top {
      z-index: 2147483647;
    }
    .push115-modal {
      background: var(--bg-surface);
      color: var(--text-primary);
      border-radius: 14px;
      width: 420px;
      max-width: 100%;
      max-height: 90vh;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      box-shadow: var(--shadow-modal);
      border: 1px solid var(--border-color);
      animation: push115SlideIn 0.2s cubic-bezier(0.4, 0, 0.2, 1);
    }
    .push115-modal-sm {
      width: 340px;
    }

    /* Header & Tabs */
    .push115-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 16px;
      background: var(--bg-header);
      border-bottom: 1px solid var(--border-color);
    }
    .push115-header-title {
      display: flex;
      align-items: center;
      gap: 9px;
      font-size: 15px;
      font-weight: 600;
      color: var(--text-primary);
      margin: 0;
    }
    .push115-close-btn {
      width: 28px;
      height: 28px;
      border: none;
      border-radius: 7px;
      background: transparent;
      color: var(--text-secondary);
      font-size: 18px;
      line-height: 1;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: background 0.15s, color 0.15s;
    }
    .push115-close-btn:hover {
      background: var(--border-color);
      color: var(--text-primary);
    }

    .push115-tabs {
      display: flex;
      background: var(--bg-header);
      border-bottom: 1px solid var(--border-color);
      padding: 0 16px;
      gap: 18px;
    }
    .push115-tab {
      padding: 10px 4px;
      font-size: 13px;
      font-weight: 500;
      color: var(--text-secondary);
      cursor: pointer;
      position: relative;
      background: transparent;
      border: none;
      transition: color 0.15s;
    }
    .push115-tab:hover {
      color: var(--text-primary);
    }
    .push115-tab.active {
      color: var(--accent);
      font-weight: 600;
    }
    .push115-tab.active::after {
      content: '';
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      height: 2px;
      border-radius: 2px;
      background: var(--accent);
    }

    /* Body & Sections */
    .push115-body {
      padding: 16px;
      overflow-y: auto;
    }
    .push115-tab-content {
      display: none;
    }
    .push115-tab-content.active {
      display: block;
    }
    .push115-section {
      margin-bottom: 13px;
    }
    .push115-section:last-child {
      margin-bottom: 0;
    }
    .push115-label-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 6px;
    }
    .push115-label {
      display: block;
      font-size: 12px;
      font-weight: 500;
      color: var(--text-secondary);
      margin-bottom: 6px;
    }
    .push115-label-row .push115-label {
      margin-bottom: 0;
    }
    .push115-badge {
      font-size: 11px;
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--bg-subtle);
      color: var(--text-secondary);
      font-weight: 500;
    }
    .push115-badge.has-links {
      background: var(--accent-soft);
      color: var(--accent);
      font-weight: 600;
    }
    .push115-hint {
      font-size: 11px;
      color: var(--text-secondary);
      margin-top: 5px;
      line-height: 1.4;
    }
    .push115-divider {
      height: 1px;
      background: var(--border-color);
      margin: 14px 0;
    }

    /* Inputs & Controls */
    .push115-input,
    .push115-select,
    .push115-textarea {
      width: 100%;
      padding: 8px 10px;
      border: 1px solid var(--border-input);
      border-radius: 8px;
      font-size: 13px;
      background: var(--bg-input);
      color: var(--text-primary);
      transition: border-color 0.15s, box-shadow 0.15s;
      font-family: inherit;
    }
    .push115-textarea {
      font-family: ui-monospace, "SF Mono", Menlo, Monaco, Consolas, monospace;
      font-size: 12px;
      resize: vertical;
      min-height: 74px;
    }
    .push115-input:focus,
    .push115-select:focus,
    .push115-textarea:focus {
      outline: none;
      border-color: var(--accent);
      box-shadow: 0 0 0 3px var(--accent-soft);
    }
    .push115-checkbox-group {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .push115-checkbox {
      width: 16px;
      height: 16px;
      cursor: pointer;
      accent-color: var(--accent);
      margin: 0;
    }
    .push115-checkbox-label {
      font-size: 13px;
      color: var(--text-primary);
      cursor: pointer;
      user-select: none;
    }
    .push115-row {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 12px;
      color: var(--text-secondary);
    }
    .push115-row .push115-input {
      width: 82px;
      text-align: center;
    }

    /* Buttons */
    .push115-btn-group {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .push115-btn-row {
      display: flex;
      gap: 8px;
    }
    .push115-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 9px 14px;
      border: none;
      border-radius: 9px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      transition: background 0.15s, transform 0.1s, opacity 0.15s;
      font-family: inherit;
    }
    .push115-btn-full {
      width: 100%;
    }
    .push115-btn-flex {
      flex: 1;
    }
    .push115-btn-primary {
      background: var(--accent);
      color: #fff;
    }
    .push115-btn-primary:hover:not(:disabled) {
      background: var(--accent-hover);
    }
    .push115-btn-secondary {
      background: var(--accent-soft);
      color: var(--accent);
    }
    .push115-btn-secondary:hover:not(:disabled) {
      background: var(--accent-soft-hover);
    }
    .push115-btn-ghost {
      background: var(--bg-subtle);
      color: var(--text-secondary);
    }
    .push115-btn-ghost:hover:not(:disabled) {
      color: var(--text-primary);
    }
    .push115-btn:active:not(:disabled) {
      transform: scale(0.985);
    }
    .push115-btn:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }

    /* Status banner */
    .push115-status {
      padding: 9px 12px;
      border-radius: 8px;
      font-size: 12px;
      font-weight: 500;
      margin-bottom: 12px;
      word-break: break-word;
    }
    .push115-status.success {
      background: rgba(52, 199, 89, 0.14);
      color: #248a3d;
    }
    .push115-status.error {
      background: rgba(255, 59, 48, 0.14);
      color: #d70015;
    }
    .push115-status.info {
      background: rgba(0, 122, 255, 0.14);
      color: #0066cc;
    }
    .dark-theme .push115-status.success { color: #5ce07d; }
    .dark-theme .push115-status.error { color: #ff6961; }
    .dark-theme .push115-status.info { color: #5ac8fa; }

    .push115-auth-badge {
      font-size: 11px;
      color: var(--text-secondary);
      background: var(--bg-subtle);
      padding: 6px 10px;
      border-radius: 7px;
      margin-bottom: 8px;
    }

    /* Link Preview & Confirm Modal */
    .push115-link-box {
      background: var(--bg-subtle);
      padding: 10px 12px;
      border-radius: 8px;
      word-break: break-all;
      font-size: 11px;
      color: var(--text-primary);
      max-height: 76px;
      overflow-y: auto;
      margin-bottom: 12px;
      font-family: ui-monospace, "SF Mono", Menlo, Monaco, Consolas, monospace;
    }
    .push115-link-list {
      background: var(--bg-subtle);
      border-radius: 8px;
      max-height: 150px;
      overflow-y: auto;
      padding: 6px 8px;
      margin-bottom: 12px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .push115-link-item {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 11px;
      color: var(--text-primary);
      font-family: ui-monospace, "SF Mono", Menlo, Monaco, Consolas, monospace;
    }
    .push115-link-type {
      flex: 0 0 auto;
      font-size: 10px;
      font-weight: 600;
      padding: 1px 6px;
      border-radius: 4px;
      background: var(--accent-soft);
      color: var(--accent);
      font-family: inherit;
    }
    .push115-link-text {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      flex: 1;
    }
    .push115-modal-footer {
      padding: 12px 16px;
      border-top: 1px solid var(--border-color);
      background: var(--bg-header);
      display: flex;
      justify-content: flex-end;
      gap: 10px;
    }

    /* QR Code */
    .push115-qrcode-container {
      text-align: center;
    }
    .push115-qrcode-wrapper {
      display: flex;
      justify-content: center;
      align-items: center;
      height: 196px;
    }
    .push115-qrcode-wrapper canvas,
    .push115-qrcode-wrapper img {
      width: 180px;
      height: 180px;
      border-radius: 8px;
      background: #fff;
    }
    .push115-qrcode-status {
      font-size: 13px;
      font-weight: 500;
      color: var(--text-primary);
      margin-top: 8px;
    }
    .push115-qrcode-tip {
      font-size: 11px;
      color: var(--text-secondary);
      margin-top: 4px;
    }
    .push115-spinner {
      display: inline-block;
      width: 26px;
      height: 26px;
      border: 3px solid var(--accent-soft);
      border-top-color: var(--accent);
      border-radius: 50%;
      animation: push115Spin 0.8s linear infinite;
    }

    /* Optional Floating Corner Button */
    .push115-fab {
      position: fixed;
      right: 16px;
      width: 42px;
      height: 42px;
      border-radius: 50%;
      border: 1px solid var(--border-color);
      background: var(--bg-surface);
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.18);
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      opacity: 0.72;
      z-index: 2147483645;
      transition: opacity 0.18s, transform 0.15s, box-shadow 0.15s;
      padding: 0;
      touch-action: none;
      user-select: none;
    }
    .push115-fab:hover {
      opacity: 1;
      transform: scale(1.06);
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.24);
    }

    @keyframes push115Fade {
      from { opacity: 0; }
      to { opacity: 1; }
    }
    @keyframes push115SlideIn {
      from { opacity: 0; transform: scale(0.96) translateY(6px); }
      to { opacity: 1; transform: scale(1) translateY(0); }
    }
    @keyframes push115Spin {
      to { transform: rotate(360deg); }
    }
  `;

  let shadowHost = null;
  let shadowRoot = null;
  let rootEl = null;
  let stickyToastEl = null;
  let stickyToastToken = 0;
  let normalToastEl = null;
  let normalToastTimer = null;
  let mainPanelOverlay = null;
  let confirmModalOverlay = null;
  let qrModalOverlay = null;
  let floatingBtnEl = null;
  let qrPollSessionId = 0;
  let statusTimer = null;

  function ensureShadowRoot() {
    if (shadowRoot && shadowHost && shadowHost.isConnected) {
      return shadowRoot;
    }

    // Reset overlay/widget references if recreating after host removal
    stickyToastEl = null;
    normalToastEl = null;
    mainPanelOverlay = null;
    confirmModalOverlay = null;
    qrModalOverlay = null;
    floatingBtnEl = null;

    shadowHost = document.createElement('div');
    shadowHost.style.cssText = 'all: initial; position: static;';
    shadowRoot = shadowHost.attachShadow({ mode: 'closed' });

    const styleEl = document.createElement('style');
    styleEl.textContent = SHADOW_CSS;
    shadowRoot.appendChild(styleEl);

    rootEl = document.createElement('div');
    rootEl.className = 'push115-root';
    shadowRoot.appendChild(rootEl);

    applyTheme();
    (document.body || document.documentElement).appendChild(shadowHost);
    return shadowRoot;
  }

  function applyTheme() {
    if (!rootEl) return;
    const theme = getConfig(CONFIG_KEYS.THEME) || 'auto';
    const prefersDark =
      typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const isDark = theme === 'dark' || (theme === 'auto' && prefersDark);
    rootEl.classList.toggle('dark-theme', isDark);
  }

  function formatAuthBadgeText() {
    const cookie = parseCookieString(getConfig(CONFIG_KEYS.COOKIE));
    if (cookie) {
      const app = getConfig(CONFIG_KEYS.LOGIN_APP) || 'wechatmini';
      return t('auth_mode_cookie', { app });
    }
    return t('auth_mode_browser');
  }

  function populateSaveDirSelect(selectEl, selectedCid) {
    if (!selectEl) return;
    const rootLabel = t('root_path_name');
    const normalizedCid = Push115PathUtils.normalizeCid(selectedCid) || '0';
    const options = Push115PathUtils.buildPathOptions(getConfig(CONFIG_KEYS.SAVE_PATH_LIST) || '', rootLabel);
    const hasCurrent = options.some(item => item.cid === normalizedCid);
    const allOptions = hasCurrent ? options : [...options, { name: '', cid: normalizedCid }];

    selectEl.textContent = '';
    for (const item of allOptions) {
      const opt = el('option', {
        value: item.cid,
        textContent: Push115PathUtils.formatPathLabel(item, rootLabel),
      });
      if (item.cid === normalizedCid) opt.selected = true;
      selectEl.appendChild(opt);
    }
  }

  const ui = {
    showToast(type, msg, timeout = 3200) {
      ensureShadowRoot();
      if (normalToastTimer) {
        clearTimeout(normalToastTimer);
        normalToastTimer = null;
      }
      if (normalToastEl) {
        normalToastEl.remove();
        normalToastEl = null;
      }
      normalToastEl = el('div', { className: `push115-toast ${type}` }, [
        el('span', { textContent: msg }),
      ]);
      rootEl.appendChild(normalToastEl);
      if (timeout > 0) {
        normalToastTimer = setTimeout(() => {
          normalToastEl?.remove();
          normalToastEl = null;
        }, timeout);
      }
    },

    showStickyToast(type, msg, withSpinner = true) {
      ensureShadowRoot();
      stickyToastToken++;
      const token = stickyToastToken;
      if (stickyToastEl) {
        stickyToastEl.remove();
        stickyToastEl = null;
      }

      const closeBtn = el('button', {
        type: 'button',
        className: 'push115-toast-close',
        textContent: '×',
        title: t('modal_cancel'),
      });
      closeBtn.addEventListener('click', () => {
        if (stickyToastEl && stickyToastToken === token) {
          stickyToastEl.remove();
          stickyToastEl = null;
        }
      });

      stickyToastEl = el('div', { className: `push115-toast ${type}` }, [
        withSpinner ? el('span', { className: 'push115-toast-spinner' }) : null,
        el('span', { className: 'push115-sticky-msg', textContent: msg }),
        closeBtn,
      ]);
      rootEl.appendChild(stickyToastEl);
      return token;
    },

    updateStickyToast(token, type, msg) {
      if (!stickyToastEl || stickyToastToken !== token || !stickyToastEl.isConnected) return;
      stickyToastEl.className = `push115-toast ${type}`;
      const msgEl = stickyToastEl.querySelector('.push115-sticky-msg');
      if (msgEl) msgEl.textContent = msg;
    },

    hideStickyToast(token = null) {
      if (token !== null && stickyToastToken !== token) return;
      if (stickyToastEl) {
        stickyToastEl.remove();
        stickyToastEl = null;
      }
    },

    renderFloatingButton() {
      const shouldShow = Boolean(getConfig(CONFIG_KEYS.SHOW_FLOATING_BTN));
      if (!shouldShow) {
        if (floatingBtnEl) {
          floatingBtnEl.remove();
          floatingBtnEl = null;
        }
        return;
      }

      ensureShadowRoot();
      if (floatingBtnEl && floatingBtnEl.isConnected) {
        floatingBtnEl.title = t('floating_btn_title');
        return;
      }

      const clampBottom = raw => {
        const num = Number(raw);
        const maxBottom = Math.max(24, (window.innerHeight || 800) - 60);
        if (!Number.isFinite(num)) return 24;
        return Math.min(Math.max(12, Math.round(num)), maxBottom);
      };

      const btn = el(
        'button',
        {
          type: 'button',
          className: 'push115-fab',
          title: t('floating_btn_title'),
          style: { bottom: `${clampBottom(getConfig(CONFIG_KEYS.FLOATING_BTN_BOTTOM))}px` },
        },
        [createLogoIcon(24)],
      );

      let dragging = false;
      let moved = false;
      let startY = 0;
      let startBottom = 24;

      btn.addEventListener('pointerdown', e => {
        if (!isTrustedEvent(e) || e.button !== 0) return;
        dragging = true;
        moved = false;
        startY = e.clientY;
        startBottom = parseFloat(btn.style.bottom) || 24;
        if (typeof btn.setPointerCapture === 'function') {
          try {
            btn.setPointerCapture(e.pointerId);
          } catch (_) {}
        }
      });

      btn.addEventListener('pointermove', e => {
        if (!isTrustedEvent(e) || !dragging) return;
        const deltaY = startY - e.clientY;
        if (Math.abs(deltaY) > 5) moved = true;
        if (moved) {
          btn.style.bottom = `${clampBottom(startBottom + deltaY)}px`;
        }
      });

      const finishDrag = e => {
        if (!isTrustedEvent(e) || !dragging) return;
        dragging = false;
        if (moved) {
          setConfig(CONFIG_KEYS.FLOATING_BTN_BOTTOM, clampBottom(parseFloat(btn.style.bottom)));
        } else {
          openMainPanel('home');
        }
      };

      btn.addEventListener('pointerup', finishDrag);
      btn.addEventListener('pointercancel', () => {
        dragging = false;
      });

      floatingBtnEl = btn;
      rootEl.appendChild(btn);
    },
  };

  // ========== Main Panel (Home + Settings) ==========

  function showPanelStatus(type, msg, timeout = 3500) {
    if (!mainPanelOverlay) return;
    const area = mainPanelOverlay.querySelector('#push115-status-area');
    if (!area) return;
    if (statusTimer) {
      clearTimeout(statusTimer);
      statusTimer = null;
    }
    area.textContent = '';
    if (!msg) return;
    area.appendChild(el('div', { className: `push115-status ${type}`, textContent: msg }));
    if (timeout > 0) {
      statusTimer = setTimeout(() => {
        if (area) area.textContent = '';
      }, timeout);
    }
  }

  function closeMainPanel() {
    if (mainPanelOverlay) {
      mainPanelOverlay.remove();
      mainPanelOverlay = null;
    }
  }

  function openMainPanel(initialTab = 'home') {
    ensureShadowRoot();
    if (mainPanelOverlay) {
      mainPanelOverlay.remove();
      mainPanelOverlay = null;
    }

    let activeTab = initialTab === 'settings' ? 'settings' : 'home';

    const closeBtn = el('button', { type: 'button', className: 'push115-close-btn', textContent: '×' });
    closeBtn.addEventListener('click', closeMainPanel);

    const header = el('div', { className: 'push115-header' }, [
      el('div', { className: 'push115-header-title' }, [
        createLogoIcon(24),
        el('span', { id: 'push115-panel-title', textContent: t('panel_title') }),
      ]),
      closeBtn,
    ]);

    const tabHomeBtn = el('button', {
      type: 'button',
      className: `push115-tab ${activeTab === 'home' ? 'active' : ''}`,
      dataset: { tab: 'home' },
      textContent: t('tab_home'),
    });
    const tabSettingsBtn = el('button', {
      type: 'button',
      className: `push115-tab ${activeTab === 'settings' ? 'active' : ''}`,
      dataset: { tab: 'settings' },
      textContent: t('tab_settings'),
    });
    const tabsBar = el('div', { className: 'push115-tabs' }, [tabHomeBtn, tabSettingsBtn]);

    // --- Home Tab Elements ---
    const statusArea = el('div', { id: 'push115-status-area' });

    const countBadge = el('span', {
      id: 'push115-manual-count',
      className: 'push115-badge',
      textContent: t('detected_count_badge', { n: 0 }),
    });
    const manualTextarea = el('textarea', {
      id: 'push115-manual-input',
      className: 'push115-textarea',
      rows: 3,
      placeholder: t('manual_push_placeholder'),
    });
    const manualPushBtn = el('button', {
      type: 'button',
      id: 'push115-manual-push-btn',
      className: 'push115-btn push115-btn-primary push115-btn-full',
      style: { marginTop: '8px' },
      textContent: t('manual_push_btn'),
    });

    const updateManualCount = () => {
      const links = extractOfflineLinks(manualTextarea.value);
      countBadge.textContent = t('detected_count_badge', { n: links.length });
      countBadge.classList.toggle('has-links', links.length > 0);
    };
    manualTextarea.addEventListener('input', updateManualCount);

    const saveDirSelect = el('select', { id: 'push115-save-dir-select', className: 'push115-select' });
    populateSaveDirSelect(saveDirSelect, getConfig(CONFIG_KEYS.SAVE_PATH_CID));

    saveDirSelect.addEventListener('change', e => {
      if (!isTrustedEvent(e)) return;
      const cid = Push115PathUtils.normalizeCid(e.target.value) || '0';
      const found = Push115PathUtils.findPathByCid(getConfig(CONFIG_KEYS.SAVE_PATH_LIST) || '', cid);
      setConfig(CONFIG_KEYS.SAVE_PATH_CID, cid);
      setConfig(CONFIG_KEYS.SAVE_PATH, cid === '0' ? '' : found?.name || '');
    });

    const autoDeleteCheckbox = el('input', {
      type: 'checkbox',
      id: 'push115-auto-delete',
      className: 'push115-checkbox',
      checked: Boolean(getConfig(CONFIG_KEYS.AUTO_DELETE_SMALL)),
    });
    const deleteSizeInput = el('input', {
      type: 'number',
      id: 'push115-delete-size',
      className: 'push115-input',
      min: MIN_DELETE_SIZE_MB,
      max: MAX_DELETE_SIZE_MB,
      value: String(clampDeleteThresholdMB(getConfig(CONFIG_KEYS.DELETE_SIZE_THRESHOLD))),
    });
    const deleteSizeSection = el(
      'div',
      {
        id: 'push115-delete-section',
        className: 'push115-section',
        style: { display: autoDeleteCheckbox.checked ? 'block' : 'none' },
      },
      [
        el('div', { className: 'push115-row' }, [
          el('span', { id: 'label-delete-pre', textContent: t('delete_size_label_pre') }),
          deleteSizeInput,
          el('span', { id: 'label-delete-post', textContent: t('delete_size_label_post') }),
        ]),
      ],
    );

    autoDeleteCheckbox.addEventListener('change', e => {
      if (!isTrustedEvent(e)) return;
      setConfig(CONFIG_KEYS.AUTO_DELETE_SMALL, e.target.checked);
      deleteSizeSection.style.display = e.target.checked ? 'block' : 'none';
    });
    deleteSizeInput.addEventListener('change', e => {
      if (!isTrustedEvent(e)) return;
      const num = clampDeleteThresholdMB(e.target.value);
      e.target.value = String(num);
      setConfig(CONFIG_KEYS.DELETE_SIZE_THRESHOLD, num);
    });

    const autoOrganizeCheckbox = el('input', {
      type: 'checkbox',
      id: 'push115-auto-organize',
      className: 'push115-checkbox',
      checked: Boolean(getConfig(CONFIG_KEYS.AUTO_ORGANIZE)),
    });
    autoOrganizeCheckbox.addEventListener('change', e => {
      if (!isTrustedEvent(e)) return;
      setConfig(CONFIG_KEYS.AUTO_ORGANIZE, e.target.checked);
    });

    const authBadge = el('div', {
      id: 'push115-auth-badge',
      className: 'push115-auth-badge',
      textContent: formatAuthBadgeText(),
    });
    const checkLoginBtn = el(
      'button',
      { type: 'button', id: 'push115-check-login', className: 'push115-btn push115-btn-secondary push115-btn-flex' },
      [createCheckIcon(15), el('span', { textContent: t('check_login_text') })],
    );
    const qrLoginBtn = el(
      'button',
      { type: 'button', id: 'push115-login-btn', className: 'push115-btn push115-btn-secondary push115-btn-flex' },
      [createQrIcon(15), el('span', { textContent: t('login_btn') })],
    );
    const clearCookieBtn = el('button', {
      type: 'button',
      id: 'push115-clear-cookie',
      className: 'push115-btn push115-btn-ghost push115-btn-full',
      style: { display: parseCookieString(getConfig(CONFIG_KEYS.COOKIE)) ? 'inline-flex' : 'none' },
      textContent: t('clear_cookie_btn'),
    });

    manualPushBtn.addEventListener('click', async e => {
      if (!isTrustedEvent(e)) return;
      const raw = manualTextarea.value;
      if (!raw.trim()) {
        showPanelStatus('error', t('manual_push_empty'));
        return;
      }
      const links = extractOfflineLinks(raw);
      if (links.length === 0) {
        showPanelStatus('error', t('manual_push_no_links'));
        return;
      }

      manualPushBtn.disabled = true;
      manualPushBtn.textContent = t('pushing');
      const targetCid = Push115PathUtils.normalizeCid(saveDirSelect.value) || '0';

      try {
        const result = await api115.addOfflineTasks(
          links.map(item => item.url),
          targetCid,
        );

        if (result.succeeded.length > 0 && result.failed.length === 0) {
          manualTextarea.value = '';
          updateManualCount();
          showPanelStatus(
            'success',
            result.total === 1 ? t('push_success') : t('push_batch_success', { n: result.succeeded.length }),
          );
        } else if (result.succeeded.length > 0 && result.failed.length > 0) {
          manualTextarea.value = result.failed.map(f => f.url).join('\n');
          updateManualCount();
          showPanelStatus(
            'info',
            t('push_batch_partial', {
              ok: result.succeeded.length,
              fail: result.failed.length,
              err: result.failed[0]?.error || 'Unknown error',
            }),
            6000,
          );
        } else {
          showPanelStatus('error', t('push_fail') + (result.failed[0]?.error || 'Unknown error'), 5000);
        }

        if (
          result.succeeded.length > 0 &&
          (getConfig(CONFIG_KEYS.AUTO_ORGANIZE) || getConfig(CONFIG_KEYS.AUTO_DELETE_SMALL))
        ) {
          monitorTasksAndOrganize(result.succeeded, targetCid);
        }
      } catch (err) {
        showPanelStatus('error', t('push_fail') + (err?.message || 'Unknown error'), 5000);
      } finally {
        manualPushBtn.disabled = false;
        manualPushBtn.textContent = t('manual_push_btn');
      }
    });

    checkLoginBtn.addEventListener('click', async e => {
      if (!isTrustedEvent(e)) return;
      checkLoginBtn.disabled = true;
      const span = checkLoginBtn.querySelector('span');
      if (span) span.textContent = t('processing');
      try {
        const ok = await api115.checkLogin();
        showPanelStatus(ok ? 'success' : 'error', ok ? t('login_success') : t('login_fail'));
      } catch (err) {
        showPanelStatus('error', t('login_fail'));
      } finally {
        checkLoginBtn.disabled = false;
        if (span) span.textContent = t('check_login_text');
      }
    });

    qrLoginBtn.addEventListener('click', e => {
      if (!isTrustedEvent(e)) return;
      openQrLoginModal();
    });

    clearCookieBtn.addEventListener('click', e => {
      if (!isTrustedEvent(e)) return;
      setConfig(CONFIG_KEYS.COOKIE, '');
      authBadge.textContent = formatAuthBadgeText();
      clearCookieBtn.style.display = 'none';
      showPanelStatus('info', t('cookie_cleared'));
    });

    const homeTabEl = el('div', { className: `push115-tab-content ${activeTab === 'home' ? 'active' : ''}` }, [
      statusArea,
      el('div', { className: 'push115-section' }, [
        el('div', { className: 'push115-label-row' }, [
          el('label', { className: 'push115-label', for: 'push115-manual-input', textContent: t('manual_push_label') }),
          countBadge,
        ]),
        manualTextarea,
        manualPushBtn,
      ]),
      el('div', { className: 'push115-divider' }),
      el('div', { className: 'push115-section' }, [
        el('label', { className: 'push115-label', for: 'push115-save-dir-select', textContent: t('save_path_label') }),
        saveDirSelect,
        el('div', { className: 'push115-hint', textContent: t('cid_hint') }),
      ]),
      el('div', { className: 'push115-divider' }),
      el('div', { className: 'push115-section' }, [
        el('div', { className: 'push115-checkbox-group' }, [
          autoDeleteCheckbox,
          el('label', { className: 'push115-checkbox-label', for: 'push115-auto-delete', textContent: t('auto_delete_label') }),
        ]),
      ]),
      deleteSizeSection,
      el('div', { className: 'push115-section' }, [
        el('div', { className: 'push115-checkbox-group' }, [
          autoOrganizeCheckbox,
          el('label', { className: 'push115-checkbox-label', for: 'push115-auto-organize', textContent: t('auto_organize_label') }),
        ]),
        el('div', { className: 'push115-hint', textContent: t('organize_hint') }),
      ]),
      el('div', { className: 'push115-divider' }),
      el('div', { className: 'push115-section' }, [
        authBadge,
        el('div', { className: 'push115-btn-group' }, [
          el('div', { className: 'push115-btn-row' }, [checkLoginBtn, qrLoginBtn]),
          clearCookieBtn,
        ]),
      ]),
    ]);

    // --- Settings Tab Elements ---
    const langSelect = el('select', { id: 'push115-language-select', className: 'push115-select' }, [
      el('option', { value: 'zh-CN', textContent: '简体中文' }),
      el('option', { value: 'en-US', textContent: 'English' }),
    ]);
    langSelect.value = getConfig(CONFIG_KEYS.I18N_LOCALE) || 'zh-CN';
    langSelect.addEventListener('change', e => {
      if (!isTrustedEvent(e)) return;
      setConfig(CONFIG_KEYS.I18N_LOCALE, e.target.value);
      registerMenuCommands();
      ui.renderFloatingButton();
      openMainPanel('settings');
    });

    const themeSelect = el('select', { id: 'push115-theme-select', className: 'push115-select' }, [
      el('option', { value: 'auto', textContent: t('theme_auto') }),
      el('option', { value: 'light', textContent: t('theme_light') }),
      el('option', { value: 'dark', textContent: t('theme_dark') }),
    ]);
    themeSelect.value = getConfig(CONFIG_KEYS.THEME) || 'auto';
    themeSelect.addEventListener('change', e => {
      if (!isTrustedEvent(e)) return;
      setConfig(CONFIG_KEYS.THEME, e.target.value);
      applyTheme();
    });

    const saveDirsTextarea = el('textarea', {
      id: 'push115-save-dirs-input',
      className: 'push115-textarea',
      rows: 4,
      placeholder: t('save_dirs_placeholder'),
      value: getConfig(CONFIG_KEYS.SAVE_PATH_LIST) || '',
    });
    const handleDirsUpdate = value => {
      setConfig(CONFIG_KEYS.SAVE_PATH_LIST, value);
      populateSaveDirSelect(saveDirSelect, getConfig(CONFIG_KEYS.SAVE_PATH_CID));
    };
    saveDirsTextarea.addEventListener('input', e => {
      if (!isTrustedEvent(e)) return;
      handleDirsUpdate(e.target.value);
    });
    saveDirsTextarea.addEventListener('change', e => {
      if (!isTrustedEvent(e)) return;
      handleDirsUpdate(e.target.value);
    });

    const autoDetectCheckbox = el('input', {
      type: 'checkbox',
      id: 'push115-auto-detect',
      className: 'push115-checkbox',
      checked: Boolean(getConfig(CONFIG_KEYS.AUTO_DETECT)),
    });
    autoDetectCheckbox.addEventListener('change', e => {
      if (!isTrustedEvent(e)) return;
      setConfig(CONFIG_KEYS.AUTO_DETECT, e.target.checked);
      registerMenuCommands();
    });

    const floatingBtnCheckbox = el('input', {
      type: 'checkbox',
      id: 'push115-show-floating-btn',
      className: 'push115-checkbox',
      checked: Boolean(getConfig(CONFIG_KEYS.SHOW_FLOATING_BTN)),
    });
    floatingBtnCheckbox.addEventListener('change', e => {
      if (!isTrustedEvent(e)) return;
      setConfig(CONFIG_KEYS.SHOW_FLOATING_BTN, e.target.checked);
      ui.renderFloatingButton();
    });

    const settingsTabEl = el('div', { className: `push115-tab-content ${activeTab === 'settings' ? 'active' : ''}` }, [
      el('div', { className: 'push115-section' }, [
        el('label', { className: 'push115-label', for: 'push115-language-select', textContent: t('settings_language_label') }),
        langSelect,
      ]),
      el('div', { className: 'push115-section' }, [
        el('label', { className: 'push115-label', for: 'push115-theme-select', textContent: t('settings_theme_label') }),
        themeSelect,
      ]),
      el('div', { className: 'push115-section' }, [
        el('label', { className: 'push115-label', for: 'push115-save-dirs-input', textContent: t('settings_save_dirs_label') }),
        saveDirsTextarea,
        el('div', { className: 'push115-hint', textContent: t('save_dirs_hint') }),
      ]),
      el('div', { className: 'push115-divider' }),
      el('div', { className: 'push115-section' }, [
        el('div', { className: 'push115-checkbox-group' }, [
          autoDetectCheckbox,
          el('label', { className: 'push115-checkbox-label', for: 'push115-auto-detect', textContent: t('auto_detect_label') }),
        ]),
        el('div', { className: 'push115-hint', textContent: t('auto_detect_hint') }),
      ]),
      el('div', { className: 'push115-section' }, [
        el('div', { className: 'push115-checkbox-group' }, [
          floatingBtnCheckbox,
          el('label', { className: 'push115-checkbox-label', for: 'push115-show-floating-btn', textContent: t('floating_btn_label') }),
        ]),
        el('div', { className: 'push115-hint', textContent: t('floating_btn_hint') }),
      ]),
    ]);

    const switchTab = nextTab => {
      activeTab = nextTab;
      tabHomeBtn.classList.toggle('active', nextTab === 'home');
      tabSettingsBtn.classList.toggle('active', nextTab === 'settings');
      homeTabEl.classList.toggle('active', nextTab === 'home');
      settingsTabEl.classList.toggle('active', nextTab === 'settings');
    };
    tabHomeBtn.addEventListener('click', () => switchTab('home'));
    tabSettingsBtn.addEventListener('click', () => switchTab('settings'));

    const modal = el('div', { className: 'push115-modal', id: 'push115-main-panel' }, [
      header,
      tabsBar,
      el('div', { className: 'push115-body' }, [homeTabEl, settingsTabEl]),
    ]);

    mainPanelOverlay = el('div', { className: 'push115-overlay', id: 'push115-main-overlay' }, [modal]);
    mainPanelOverlay.addEventListener('click', e => {
      if (e.target === mainPanelOverlay) closeMainPanel();
    });

    rootEl.appendChild(mainPanelOverlay);
  }

  // ========== QR Login Modal ==========

  function closeQrLoginModal() {
    qrPollSessionId++;
    if (qrModalOverlay) {
      qrModalOverlay.remove();
      qrModalOverlay = null;
    }
  }

  async function renderQrBlobInto(wrapper, blob) {
    wrapper.textContent = '';
    if (typeof createImageBitmap === 'function') {
      try {
        const bitmap = await createImageBitmap(blob);
        const canvas = el('canvas', { width: 180, height: 180 });
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, 180, 180);
          ctx.drawImage(bitmap, 0, 0, 180, 180);
        }
        if (typeof bitmap.close === 'function') bitmap.close();
        wrapper.appendChild(canvas);
        return;
      } catch (e) {
        // Fallback below
      }
    }

    const pngBlob = typeof Blob !== 'undefined' && blob instanceof Blob ? new Blob([blob], { type: 'image/png' }) : null;
    if (!pngBlob) {
      throw new Error('Failed to decode QR image');
    }

    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to decode QR image'));
      reader.readAsDataURL(pngBlob);
    });
    wrapper.appendChild(el('img', { src: dataUrl, alt: '115 QR Code' }));
  }

  function openQrLoginModal() {
    ensureShadowRoot();
    closeQrLoginModal();

    const sessionId = qrPollSessionId;
    const locale = getConfig(CONFIG_KEYS.I18N_LOCALE) || 'zh-CN';
    const isEn = locale === 'en-US';

    const appSelect = el(
      'select',
      { id: 'push115-app-select', className: 'push115-select' },
      LOGIN_APPS.map(app =>
        el('option', {
          value: app.value,
          textContent: isEn ? app.en : app.zh,
        }),
      ),
    );
    appSelect.value = getConfig(CONFIG_KEYS.LOGIN_APP) || 'wechatmini';

    const startBtn = el('button', {
      type: 'button',
      id: 'push115-login-start',
      className: 'push115-btn push115-btn-primary push115-btn-full',
      textContent: t('qr_start_btn'),
    });

    const selectArea = el('div', { id: 'push115-login-select-area' }, [
      el('div', { className: 'push115-label', style: { textAlign: 'center', marginBottom: '10px' }, textContent: t('qr_select_label') }),
      el('div', { className: 'push115-section' }, [appSelect]),
      el('div', { className: 'push115-hint', style: { textAlign: 'center', marginBottom: '16px' }, textContent: t('qr_select_hint') }),
      startBtn,
    ]);

    const qrWrapper = el('div', { id: 'push115-qrcode-wrapper', className: 'push115-qrcode-wrapper' }, [
      el('span', { className: 'push115-spinner' }),
    ]);
    const statusEl = el('div', { id: 'push115-qrcode-status', className: 'push115-qrcode-status', textContent: t('qr_loading') });
    const tipEl = el('div', { id: 'push115-qrcode-tip', className: 'push115-qrcode-tip', textContent: t(`qr_tip_${appSelect.value}`) });

    const qrArea = el('div', { id: 'push115-qrcode-area', style: { display: 'none' } }, [
      el('div', { className: 'push115-qrcode-container' }, [qrWrapper, statusEl, tipEl]),
    ]);

    const cancelBtn = el('button', {
      type: 'button',
      id: 'push115-login-cancel',
      className: 'push115-btn push115-btn-secondary',
      textContent: t('modal_cancel'),
    });
    cancelBtn.addEventListener('click', closeQrLoginModal);

    appSelect.addEventListener('change', () => {
      tipEl.textContent = t(`qr_tip_${appSelect.value}`);
    });

    startBtn.addEventListener('click', async e => {
      if (!isTrustedEvent(e)) return;
      const selectedApp = appSelect.value;
      tipEl.textContent = t(`qr_tip_${selectedApp}`);
      selectArea.style.display = 'none';
      qrArea.style.display = 'block';

      try {
        const tokenResult = await api115.getQrToken();
        if (sessionId !== qrPollSessionId) return;

        if (!tokenResult || tokenResult.state !== 1 || !tokenResult.data?.uid) {
          throw new Error(t('qr_token_fail'));
        }

        const { uid, time, sign } = tokenResult.data;
        const qrBlob = await api115.getQrImageBlob(uid);
        if (sessionId !== qrPollSessionId) return;

        await renderQrBlobInto(qrWrapper, qrBlob);
        if (sessionId !== qrPollSessionId) return;
        statusEl.textContent = t('qr_scan_wait');

        while (sessionId === qrPollSessionId) {
          try {
            const statusResult = await api115.getQrStatus(uid, time, sign);
            if (sessionId !== qrPollSessionId) return;

            if (!statusResult || statusResult.state !== 1 || !statusResult.data) {
              throw new Error(t('qr_status_fail'));
            }

            const status = statusResult.data.status;
            if (status === 0) {
              statusEl.textContent = t('qr_scan_wait');
            } else if (status === 1) {
              statusEl.textContent = t('qr_scanned');
            } else if (status === 2) {
              statusEl.textContent = t('qr_exchanging');
              try {
                const loginResult = await api115.loginWithQr(uid, selectedApp);
                if (sessionId !== qrPollSessionId) return;

                if (!loginResult || loginResult.state !== 1 || !loginResult.data?.cookie) {
                  throw new Error(loginResult?.error || t('qr_exchange_fail'));
                }

                const cookieStr = parseCookieString(loginResult.data.cookie);
                if (!cookieStr) {
                  throw new Error('Empty cookie returned');
                }

                setConfig(CONFIG_KEYS.COOKIE, cookieStr);
                setConfig(CONFIG_KEYS.LOGIN_APP, selectedApp);
                statusEl.textContent = t('qr_done');

                if (mainPanelOverlay) {
                  const authBadge = mainPanelOverlay.querySelector('#push115-auth-badge');
                  const clearCookieBtn = mainPanelOverlay.querySelector('#push115-clear-cookie');
                  if (authBadge) authBadge.textContent = formatAuthBadgeText();
                  if (clearCookieBtn) clearCookieBtn.style.display = 'inline-flex';
                  showPanelStatus('success', t('qr_login_saved', { app: selectedApp }), 4500);
                } else {
                  ui.showToast('success', t('qr_login_saved', { app: selectedApp }), 4500);
                }

                setTimeout(() => {
                  if (sessionId === qrPollSessionId) {
                    closeQrLoginModal();
                  }
                }, 900);
              } catch (loginErr) {
                statusEl.textContent = t('qr_exchange_fail') + (loginErr?.message || 'Unknown error');
              }
              break;
            } else if (status === -1) {
              statusEl.textContent = t('qr_expired');
              break;
            } else if (status === -2) {
              statusEl.textContent = t('qr_canceled');
              break;
            }

            await sleep(1500);
          } catch (pollErr) {
            if (sessionId !== qrPollSessionId) return;
            await sleep(2000);
          }
        }
      } catch (err) {
        if (sessionId !== qrPollSessionId) return;
        statusEl.textContent = t('qr_error_prefix') + (err?.message || 'Unknown error');
      }
    });

    const closeX = el('button', { type: 'button', className: 'push115-close-btn', textContent: '×' });
    closeX.addEventListener('click', closeQrLoginModal);

    const modal = el('div', { className: 'push115-modal push115-modal-sm', id: 'push115-qr-modal' }, [
      el('div', { className: 'push115-header' }, [
        el('h3', { className: 'push115-header-title' }, [
          createLogoIcon(22),
          el('span', { textContent: t('qr_title') }),
        ]),
        closeX,
      ]),
      el('div', { className: 'push115-body' }, [selectArea, qrArea]),
      el('div', { className: 'push115-modal-footer' }, [cancelBtn]),
    ]);

    qrModalOverlay = el('div', { className: 'push115-overlay top', id: 'push115-qr-overlay' }, [modal]);
    qrModalOverlay.addEventListener('click', e => {
      if (e.target === qrModalOverlay) closeQrLoginModal();
    });

    rootEl.appendChild(qrModalOverlay);
  }

  // ========== Link Detection Confirm Modal ==========

  function closeConfirmModal() {
    if (confirmModalOverlay) {
      confirmModalOverlay.remove();
      confirmModalOverlay = null;
    }
  }

  function openConfirmModal(links) {
    if (!Array.isArray(links) || links.length === 0) return;
    ensureShadowRoot();
    closeConfirmModal();

    const isBatch = links.length > 1;
    const currentCid = Push115PathUtils.normalizeCid(getConfig(CONFIG_KEYS.SAVE_PATH_CID)) || '0';

    const closeX = el('button', { type: 'button', className: 'push115-close-btn', textContent: '×' });
    closeX.addEventListener('click', closeConfirmModal);

    const header = el('div', { className: 'push115-header' }, [
      el('h3', {
        className: 'push115-header-title',
        textContent: isBatch ? t('modal_batch_title', { n: links.length }) : t('modal_title'),
      }),
      closeX,
    ]);

    const bodyChildren = [];
    if (isBatch) {
      bodyChildren.push(
        el('div', { className: 'push115-label', textContent: t('modal_batch_summary', { n: links.length }) }),
      );
      bodyChildren.push(
        el(
          'div',
          { className: 'push115-link-list' },
          links.map((item, idx) =>
            el('div', { className: 'push115-link-item' }, [
              el('span', { className: 'push115-link-type', textContent: `${idx + 1}. ${item.type}` }),
              el('span', { className: 'push115-link-text', textContent: item.url, title: item.url }),
            ]),
          ),
        ),
      );
    } else {
      bodyChildren.push(
        el('div', { className: 'push115-label' }, [
          `${t('modal_detect')} `,
          el('strong', { textContent: links[0].type }),
          ` ${t('modal_link_type')}`,
        ]),
      );
      bodyChildren.push(el('div', { className: 'push115-link-box', textContent: links[0].url }));
    }

    const dirSelect = el('select', { id: 'push115-modal-save-dir', className: 'push115-select' });
    populateSaveDirSelect(dirSelect, currentCid);

    bodyChildren.push(
      el('div', { className: 'push115-row', style: { marginBottom: '6px' } }, [
        el('span', { style: { whiteSpace: 'nowrap' }, textContent: t('modal_path') }),
        dirSelect,
      ]),
    );
    bodyChildren.push(el('div', { className: 'push115-hint', textContent: t('modal_path_hint') }));

    const cancelBtn = el('button', {
      type: 'button',
      id: 'push115-modal-cancel',
      className: 'push115-btn push115-btn-secondary',
      textContent: t('modal_cancel'),
    });
    cancelBtn.addEventListener('click', closeConfirmModal);

    const confirmBtn = el('button', {
      type: 'button',
      id: 'push115-modal-confirm',
      className: 'push115-btn push115-btn-primary',
      textContent: t('modal_confirm'),
    });

    confirmBtn.addEventListener('click', async e => {
      if (!isTrustedEvent(e)) return;
      confirmBtn.disabled = true;
      confirmBtn.textContent = t('pushing');
      const savePathCid = Push115PathUtils.normalizeCid(dirSelect.value) || currentCid || '0';

      try {
        const result = await api115.addOfflineTasks(
          links.map(l => l.url),
          savePathCid,
        );

        if (result.succeeded.length > 0 && result.failed.length === 0) {
          closeConfirmModal();
          ui.showToast(
            'success',
            result.total === 1 ? t('push_success') : t('push_batch_success', { n: result.succeeded.length }),
          );
        } else if (result.succeeded.length > 0 && result.failed.length > 0) {
          closeConfirmModal();
          ui.showToast(
            'warning',
            t('push_batch_partial', {
              ok: result.succeeded.length,
              fail: result.failed.length,
              err: result.failed[0]?.error || 'Unknown error',
            }),
            6000,
          );
        } else {
          throw new Error(result.failed[0]?.error || 'Unknown error');
        }

        if (
          result.succeeded.length > 0 &&
          (getConfig(CONFIG_KEYS.AUTO_ORGANIZE) || getConfig(CONFIG_KEYS.AUTO_DELETE_SMALL))
        ) {
          monitorTasksAndOrganize(result.succeeded, savePathCid);
        }
      } catch (err) {
        confirmBtn.disabled = false;
        confirmBtn.textContent = t('modal_confirm');
        ui.showToast('error', t('push_fail') + (err?.message || 'Unknown error'));
      }
    });

    const modal = el('div', { className: 'push115-modal', id: 'push115-confirm-modal' }, [
      header,
      el('div', { className: 'push115-body' }, bodyChildren),
      el('div', { className: 'push115-modal-footer' }, [cancelBtn, confirmBtn]),
    ]);

    confirmModalOverlay = el('div', { className: 'push115-overlay', id: 'push115-modal-overlay' }, [modal]);
    confirmModalOverlay.addEventListener('click', e => {
      if (e.target === confirmModalOverlay) closeConfirmModal();
    });

    rootEl.appendChild(confirmModalOverlay);
  }

  // ========== Tampermonkey Menu Commands ==========

  let menuCommandIds = [];

  function registerMenuCommands() {
    if (typeof GM_unregisterMenuCommand === 'function') {
      for (const id of menuCommandIds) {
        try {
          GM_unregisterMenuCommand(id);
        } catch (e) {}
      }
    }
    menuCommandIds = [];

    if (typeof GM_registerMenuCommand !== 'function') return;

    const autoDetectOn = Boolean(getConfig(CONFIG_KEYS.AUTO_DETECT));
    const entries = [
      [t('menu_open_panel'), () => openMainPanel('home')],
      [t('menu_qr_login'), () => openQrLoginModal()],
      [t('menu_settings'), () => openMainPanel('settings')],
      [
        autoDetectOn ? t('menu_auto_detect_on') : t('menu_auto_detect_off'),
        () => {
          const next = !getConfig(CONFIG_KEYS.AUTO_DETECT);
          setConfig(CONFIG_KEYS.AUTO_DETECT, next);
          registerMenuCommands();
          if (mainPanelOverlay) {
            const cb = mainPanelOverlay.querySelector('#push115-auto-detect');
            if (cb) cb.checked = next;
          }
          ui.showToast('info', next ? t('toast_auto_detect_on') : t('toast_auto_detect_off'));
        },
      ],
    ];

    for (const [label, handler] of entries) {
      const id = GM_registerMenuCommand(label, handler);
      if (id !== undefined) menuCommandIds.push(id);
    }
  }

  // ========== Cross-Tab Config Sync & Page Listeners ==========

  function syncUIWithConfig(key) {
    if (key === CONFIG_KEYS.THEME) {
      applyTheme();
    } else if (key === CONFIG_KEYS.I18N_LOCALE) {
      registerMenuCommands();
      ui.renderFloatingButton();
      if (mainPanelOverlay) {
        const isSettings = mainPanelOverlay.querySelector('.push115-tab[data-tab="settings"]')?.classList.contains('active');
        openMainPanel(isSettings ? 'settings' : 'home');
      }
    } else if (key === CONFIG_KEYS.AUTO_DETECT) {
      registerMenuCommands();
      if (mainPanelOverlay) {
        const cb = mainPanelOverlay.querySelector('#push115-auto-detect');
        if (cb) cb.checked = Boolean(getConfig(CONFIG_KEYS.AUTO_DETECT));
      }
    } else if (key === CONFIG_KEYS.SHOW_FLOATING_BTN || key === CONFIG_KEYS.FLOATING_BTN_BOTTOM) {
      ui.renderFloatingButton();
      if (mainPanelOverlay) {
        const cb = mainPanelOverlay.querySelector('#push115-show-floating-btn');
        if (cb) cb.checked = Boolean(getConfig(CONFIG_KEYS.SHOW_FLOATING_BTN));
      }
    } else if (key === CONFIG_KEYS.SAVE_PATH_LIST || key === CONFIG_KEYS.SAVE_PATH_CID) {
      if (mainPanelOverlay) {
        const select = mainPanelOverlay.querySelector('#push115-save-dir-select');
        populateSaveDirSelect(select, getConfig(CONFIG_KEYS.SAVE_PATH_CID));
        const dirsInput = mainPanelOverlay.querySelector('#push115-save-dirs-input');
        if (dirsInput && shadowRoot?.activeElement !== dirsInput) {
          dirsInput.value = getConfig(CONFIG_KEYS.SAVE_PATH_LIST) || '';
        }
      }
      if (confirmModalOverlay) {
        const modalSelect = confirmModalOverlay.querySelector('#push115-modal-save-dir');
        populateSaveDirSelect(modalSelect, getConfig(CONFIG_KEYS.SAVE_PATH_CID));
      }
    } else if (key === CONFIG_KEYS.COOKIE || key === CONFIG_KEYS.LOGIN_APP) {
      if (mainPanelOverlay) {
        const authBadge = mainPanelOverlay.querySelector('#push115-auth-badge');
        const clearCookieBtn = mainPanelOverlay.querySelector('#push115-clear-cookie');
        if (authBadge) authBadge.textContent = formatAuthBadgeText();
        if (clearCookieBtn) {
          clearCookieBtn.style.display = parseCookieString(getConfig(CONFIG_KEYS.COOKIE)) ? 'inline-flex' : 'none';
        }
      }
    } else if (key === CONFIG_KEYS.AUTO_DELETE_SMALL || key === CONFIG_KEYS.DELETE_SIZE_THRESHOLD) {
      if (mainPanelOverlay) {
        const cb = mainPanelOverlay.querySelector('#push115-auto-delete');
        const section = mainPanelOverlay.querySelector('#push115-delete-section');
        const sizeInput = mainPanelOverlay.querySelector('#push115-delete-size');
        const enabled = Boolean(getConfig(CONFIG_KEYS.AUTO_DELETE_SMALL));
        if (cb) cb.checked = enabled;
        if (section) section.style.display = enabled ? 'block' : 'none';
        if (sizeInput && shadowRoot?.activeElement !== sizeInput) {
          sizeInput.value = String(clampDeleteThresholdMB(getConfig(CONFIG_KEYS.DELETE_SIZE_THRESHOLD)));
        }
      }
    } else if (key === CONFIG_KEYS.AUTO_ORGANIZE) {
      if (mainPanelOverlay) {
        const cb = mainPanelOverlay.querySelector('#push115-auto-organize');
        if (cb) cb.checked = Boolean(getConfig(CONFIG_KEYS.AUTO_ORGANIZE));
      }
    }
  }

  function isFromOurUi(event) {
    if (!shadowHost) return false;
    if (event.target === shadowHost) return true;
    if (typeof event.composedPath === 'function') {
      const path = event.composedPath();
      if (Array.isArray(path) && path.includes(shadowHost)) return true;
    }
    return typeof Node !== 'undefined' && event.target instanceof Node && shadowHost.contains(event.target);
  }

  function init() {
    loadAllConfig();
    registerMenuCommands();
    ui.renderFloatingButton();

    if (typeof GM_addValueChangeListener === 'function') {
      for (const key of Object.values(CONFIG_KEYS)) {
        GM_addValueChangeListener(key, (_name, _oldValue, newValue) => {
          configCache[key] = newValue === undefined ? DEFAULT_CONFIG[key] : newValue;
          syncUIWithConfig(key);
        });
      }
    }

    if (typeof window.matchMedia === 'function') {
      const mql = window.matchMedia('(prefers-color-scheme: dark)');
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', () => {
          if (getConfig(CONFIG_KEYS.THEME) === 'auto') applyTheme();
        });
      }
    }

    document.addEventListener('click', e => {
      if (!isTrustedEvent(e)) return;
      if (!getConfig(CONFIG_KEYS.AUTO_DETECT)) return;
      if (isFromOurUi(e)) return;

      const target = e.target;
      const link = target && typeof target.closest === 'function' ? target.closest('a') : null;
      if (!link) return;

      const href = link.href || link.getAttribute('href') || '';
      if (href.startsWith('magnet:') || href.startsWith('ed2k://')) {
        const links = extractOfflineLinks(href);
        if (links.length > 0) {
          e.preventDefault();
          openConfirmModal(links);
        }
      }
    });

    document.addEventListener('copy', e => {
      if (!isTrustedEvent(e)) return;
      if (!getConfig(CONFIG_KEYS.AUTO_DETECT)) return;
      if (isFromOurUi(e)) return;

      const selected = getSelectedText();
      if (!selected || selected.length > MAX_AUTO_COPY_TEXT_LEN) return;

      const links = extractOfflineLinks(selected);
      if (links.length > 0) {
        openConfirmModal(links);
      }
    });

    document.addEventListener('keydown', e => {
      if (!isTrustedEvent(e) || e.key !== 'Escape') return;
      if (qrModalOverlay) {
        closeQrLoginModal();
      } else if (confirmModalOverlay) {
        closeConfirmModal();
      } else if (mainPanelOverlay) {
        closeMainPanel();
      }
    });
  }

  init();
})();
