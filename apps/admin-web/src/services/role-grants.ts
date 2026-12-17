export type RoleBinding={roleId:string;roleName?:string|undefined;scope:'platform'|'all_sites'|'sites';siteIds:string[]};
export function matchesGrant(bindings:RoleBinding[],role:string,scope:string){
 return (!role&&!scope)||bindings.some(binding=>(!role||binding.roleId===role)&&(!scope||binding.scope===scope));
}
export function groupGrants(bindings:RoleBinding[]){
 const groups=new Map<string,{roleId:string;roleName?:string|undefined;bindings:RoleBinding[]}>();
 for(const binding of bindings){
  let group=groups.get(binding.roleId);
  if(!group){group={roleId:binding.roleId,roleName:binding.roleName,bindings:[]};groups.set(binding.roleId,group);}
  group.bindings.push(binding);
 }
 return [...groups.values()];
}
