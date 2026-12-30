import {PGlite} from '@electric-sql/pglite';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const db=new PGlite();
for(let file of ['fixture/fixture','fixture/seed','fixture/registration','fixture/push','HC_V5_3_PUSH_QUEUE','Validation-RC6','Migration-RC6','fixture/legacy7','RC6-to-RC7','RC8-Contacts','fixture/extended7','fixture/permissions7','fixture/workers','fixture/extra','fixture/whatsapp','fixture/bulk','fixture/contacts','fixture/link9','RC9-to-RC10','fixture/manage','RC10-to-RC11','RC11-to-RC12','RC11-to-RC12','Check-RC13','Validation-RC13','RC12-to-RC13','RC12-to-RC13','fixture/private12','fixture/bulk','fixture/broadcast11','fixture/features13','fixture/events13','fixture/expiry13','fixture/permissions7','fixture/whatsapp','Check-RC13','Validation-RC14','RC13-to-RC14','RC13-to-RC14','fixture/rules14','fixture/quota14','fixture/events13','fixture/contacts','fixture/private12','Validation-RC15','RC14-to-RC15','RC14-to-RC15','fixture/messages15','fixture/bulk','fixture/contacts','fixture/events13','Payment-Summary-RC15','Payment-Summary-RC15','fixture/card','fixture/postcheck','RC23','RC23','test23']){
try{console.time(file);await db.exec(fs.readFileSync(file+'.sql','utf8'));console.timeEnd(file)}catch(e){console.log(file,e.message,e.position,e.query?.slice(e.position-90,+e.position+90),e.where,e.detail);process.exit(1)}
}
await db.close();






















