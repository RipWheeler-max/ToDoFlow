export function normalizeEmail(address:string):string
export function validEmailAddress(address:string):boolean
export function emailCredential(address:string,password:string):Promise<{email:string;proof:string}>
export function authErrorText(code?:string,status?:number):string
export function loginError(status:number):string
