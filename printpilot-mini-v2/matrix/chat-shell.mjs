// Reuse the current PrintPilot messenger markup and styles, without its
// legacy client script. Kept outside the Worker/public-preview entrypoints.
import {messengerHtml} from '../src/messenger-ui.js';
export function matrixMessengerHtml(){
 const original=messengerHtml(false),start=original.indexOf('<script>'),end=original.lastIndexOf('</script>');
 if(start<0||end<=start||original.slice(start+8,end).includes('<script>'))throw Error('Legacy shell changed');
 const html=(original.slice(0,start)+original.slice(end+9))
  .replace('<button id="newChat"','<button id="matrixSecurity" class="btn" type="button">Geräte &amp; Sicherheit</button><button id="matrixLock" class="btn" type="button" disabled>Sperren</button><button id="matrixLogout" class="btn" type="button" disabled>Abmelden</button><button id="newChat"')
  .replace('ISOLIERTER TEST-PILOT · Verschlüsselte Speicherung auf dem Server, KEINE Ende-zu-Ende-Verschlüsselung. Nur erfundene Testnachrichten verwenden.','ISOLIERTER MATRIX-TEST · Nur Musterdaten. Ohne bestätigte Sitzung bleibt der Messenger gesperrt.');
 if(/<script\b|\/api\/v2\/messenger|KEINE Ende-zu-Ende/i.test(html)||!html.includes('id="matrixSecurity"'))throw Error('Matrix shell could not be isolated');
 return html;
}
