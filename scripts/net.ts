// Netzwerk-Helfer für die Startskripte.
import { createSocket } from 'node:dgram'
import { connect } from 'node:net'

/** Adresse dieses Computers im Netz. „connect“ sendet bei UDP nichts. */
export function lanAddress(): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = createSocket('udp4')
    socket.on('error', reject)
    socket.connect(53, '192.0.2.1', () => {
      resolve(socket.address().address)
      socket.close()
    })
  })
}

/** Antwortet auf diesem Port schon ein Programm? */
export async function isTaken(port: number): Promise<boolean> {
  const answers = ['127.0.0.1', '::1'].map(
    (host) =>
      new Promise<boolean>((resolve) => {
        const socket = connect({ port, host })
        socket.once('connect', () => {
          socket.destroy()
          resolve(true)
        })
        socket.once('error', () => resolve(false))
      }),
  )
  return (await Promise.all(answers)).includes(true)
}
