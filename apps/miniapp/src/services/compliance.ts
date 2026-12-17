import {client} from './api';
import {loginCode} from './platform';
export async function reauthenticate(){return client.call('reauthenticate',{body:{code:await loginCode()}})}
