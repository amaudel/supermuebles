export interface PersonalUser { id:string; email:string; name:string|null; role:string }
export function personalToken(req:Request):string;
export function personalSession(req:Request,db:D1Database):Promise<PersonalUser|null>;
export function personalLogin(db:D1Database,email:string,password:unknown):Promise<string|null>;
export function revokePersonal(req:Request,db:D1Database):Promise<void>;
export function isPersonalRole(role:unknown):boolean;
export function allowedPersonal(role:string,path:string):boolean;
