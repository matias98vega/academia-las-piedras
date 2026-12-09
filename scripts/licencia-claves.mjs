// Genera el par de claves de las licencias (Ed25519). Se corre UNA sola vez, al subir el servidor:
//   node scripts/licencia-claves.mjs
// - La clave PÚBLICA va en src/main/license-config.ts (no es secreta: solo sirve para verificar).
// - La clave PRIVADA va como secreto del servidor y en ningún otro lado:
//     cd server && npx wrangler secret put LICENSE_PRIVATE_KEY
//   Guardala también en un lugar seguro (un gestor de contraseñas). Si se pierde, hay que generar
//   claves nuevas y publicar una versión de la app con la pública nueva.
import crypto from 'node:crypto'

const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519')
const pub = publicKey.export({ format: 'der', type: 'spki' }).toString('base64')
const priv = privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64')

console.log('\nClave PÚBLICA (va en src/main/license-config.ts):\n')
console.log(pub)
console.log('\nClave PRIVADA (secreto del servidor: wrangler secret put LICENSE_PRIVATE_KEY). No la subas a GitHub:\n')
console.log(priv)
console.log('')
