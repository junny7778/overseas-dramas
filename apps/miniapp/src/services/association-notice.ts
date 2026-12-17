import {ref} from 'vue';
import {developmentStorageKey} from './development-site';
const key=developmentStorageKey('association-notice');
export const associationNotice=ref(Boolean(uni.getStorageSync(key)));
export function showAssociationNotice(){associationNotice.value=true;uni.setStorageSync(key,true);}
export function dismissAssociationNotice(){associationNotice.value=false;uni.removeStorageSync(key);}
