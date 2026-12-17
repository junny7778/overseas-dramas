<script setup lang="ts">
import logoutIcon from '../assets/logout.svg';
defineProps<{
  sections: {group: string; items: (string | boolean)[][]}[];
  current: string;
  siteContext: string;
  username: string;
}>();
defineEmits<{navigate: [resource: string]; logout: []}>();
// 按功能标识映射，权限过滤或分组顺序变化不会改变图标。
const navigationIcons:Record<string,string> = {
  'drama-studio': 'M4 4h16v16H4z M4 8h16 M8 4v4 M16 4v4 m-6 4 5 3-5 3z',
  sites: 'M3 5h18v14H3z M3 9h18 M7 7h.01 M10 7h.01 M7 13h4 M7 16h9',
  agents: 'M9 21V3h11v18H4V10h5 M12 7h1 M16 7h1 M12 11h1 M16 11h1 M12 15h1 M16 15h1 M13 21v-3h3v3',
  products: 'm3 7 9-4 9 4-9 4-9-4Z M3 7v10l9 4 9-4V7 M12 11v10 M7.5 5l9 4',
  channels: 'M9 3h6v5H9z M3 16h6v5H3z M15 16h6v5h-6z M12 8v4 M6 16v-4h12v4',
  'promo-links': 'm10 13 4-4 M8 16l-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0 M16 8l1-1a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0',
  merchants: 'M3 10h18l-2-6H5l-2 6Z M4 10v10h16V10 M9 20v-6h6v6 M3 10a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0',
  orders: 'M6 3h12v18l-3-2-3 2-3-2-3 2V3Z M9 7h6 M9 11h6 M9 15h3',
  ledger: 'M20 7H5a2 2 0 0 1 0-4h13v4 M3 5v14a2 2 0 0 0 2 2h15V7 M20 11h-6v6h6 M17 14h.01',
  people: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M4 21v-2a8 8 0 0 1 16 0v2',
  approvals: 'M8 5H5v16h14V5h-3 M8 3h8v4H8z m0 11 3 3 5-6',
  tickets: 'M4 14v-3a8 8 0 0 1 16 0v3 M4 12H2v6h4v-6H4 M20 12h2v6h-4v-6h2 M20 18v1a2 2 0 0 1-2 2h-6',
  faqs: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M9 9a3 3 0 1 1 5 2c-1 1-2 1-2 3 M12 17h.01',
  agreements: 'M14 3H5v18h14V8l-5-5Z M14 3v5h5 M8 12h8 M8 16h6',
  reports: 'M4 3v18h17 M8 17v-5 M13 17V7 M18 17v-8',
  'finance-workbench': 'M12 3a9 9 0 1 0 9 9h-9V3Z M16 3v5h5a7 7 0 0 0-5-5Z',
  'entry-logs': 'M14 4h6v16h-6 M3 12h12 m-4-4 4 4-4 4',
  admins: 'M3 5h18v14H3z M11 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0 M6 16a3 3 0 0 1 6 0 M15 9h3 M15 13h3',
  roles: 'm12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6l8-3Z m-4 9 3 3 5-6',
  'audit-logs': 'M11 21H4V3h13v6 M7 7h6 M7 11h3 M19 15a4 4 0 1 1-8 0 4 4 0 0 1 8 0 m-1 3 4 4',
};
const fallbackIcon = 'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z';
</script>

<template>
  <div class="admin-navigation">
    <div class="brand"><span class="brand-mark">剧</span><div><strong>短剧</strong><small>运营管理平台</small></div></div>
    <div class="navigation-menu"><nav v-for="section in sections" :key="section.group" :aria-label="section.group">
      <h3>{{ section.group }}</h3>
      <button v-for="item in section.items" :key="String(item[0])" type="button"
        :class="{active: current === item[0] || (item[0] === 'sites' && Boolean(siteContext))}"
        :aria-current="current === item[0] || (item[0] === 'sites' && Boolean(siteContext)) ? 'page' : undefined"
        @click="$emit('navigate', String(item[0]))">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false"><path :d="navigationIcons[String(item[0])] ?? fallbackIcon" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
        <span>{{ item[1] }}</span>
      </button>
    </nav></div>
    <footer class="navigation-account" aria-label="当前账号">
      <div class="navigation-account-identity"><svg class="navigation-avatar" width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false"><circle cx="12" cy="8" r="4" stroke="currentColor" stroke-width="1.6"/><path d="M4 21v-2a8 8 0 0 1 16 0v2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="navigation-username" :title="username">{{ username }}</span></div>
      <button type="button" class="navigation-logout" aria-label="退出登录" title="退出登录" @click="$emit('logout')"><span class="navigation-logout-icon" aria-hidden="true" :style="{'--logout-icon': 'url('+JSON.stringify(logoutIcon)+')'}"/></button>
    </footer>
  </div>
</template>
