import {z} from 'zod';
export const ADMIN_PASSWORD_RULE='密码须为8～32位，包含大写字母、小写字母、数字和特殊符号';
export const AdminPasswordSchema=z.string().min(8,ADMIN_PASSWORD_RULE).max(32,ADMIN_PASSWORD_RULE).regex(/[A-Z]/,ADMIN_PASSWORD_RULE).regex(/[a-z]/,ADMIN_PASSWORD_RULE).regex(/[0-9]/,ADMIN_PASSWORD_RULE).regex(/[\p{P}\p{S}]/u,ADMIN_PASSWORD_RULE);
