export function navigationInsets():Record<string,string>{
 // #ifdef MP-WEIXIN
 if(typeof uni!=='undefined'&&typeof uni.getMenuButtonBoundingClientRect==='function'){
  const window=uni.getWindowInfo();
  const menu=uni.getMenuButtonBoundingClientRect();
  const top=window.statusBarHeight||0;
  const height=menu.height+Math.max(0,menu.top-top)*2;
  return {'--native-status-top':`${top}px`,'--native-nav-height':`${top+height}px`,'--native-nav-right':`${Math.max(16,window.windowWidth-menu.left+8)}px`};
 }
 // #endif
 return {};
}
