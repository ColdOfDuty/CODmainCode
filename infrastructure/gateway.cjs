// MQTT 3.1.1 access control in front of the isolated BifroMQ network.
const net = require('node:net')
const mqtt = require('mqtt-packet')
const { randomUUID } = require('node:crypto')
net.createServer(client => {
  const parser = mqtt.parser()
  let peer, device, opening = false, service = false
  function close() { client.destroy(); peer?.destroy() }
  function deny() { console.warn('MQTT denied', device); close() }
  client.on('error', close).on('close', close).setTimeout(120000, close)
  parser.on('error', close)
  client.on('data', bytes => {
    try { parser.parse(bytes) } catch { close() }
  })
  parser.on('packet', async p => {
    try {
      if (p.cmd === 'connect' && !opening) {
        opening = true
        device = p.username
        if (p.protocolVersion !== 4 || p.will || !p.clean || !/^[A-Za-z0-9_-]{1,48}$/.test(device || '')) return deny()
        const password = p.password?.toString()
        service = device === '_bridge' && password === process.env.COD_BRIDGE
        if (!service) {
          const result = await fetch(process.env.API + '/api/v1/iot/connect', {
            method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Bridge': process.env.COD_BRIDGE },
            body: JSON.stringify({deviceId:device, secret:password}), signal: AbortSignal.timeout(5000)
          })
          if (!result.ok) return deny()
        }
        if (client.destroyed) return
        peer = net.connect(1883, 'bifromq')
        peer.on('error',close).on('close',close).pipe(client)
        p.clientId = 'cod-' + randomUUID()
        delete p.password
      } else {
        if (!peer) return deny()
        const topic = '/v1/devices/' + device + '/datas'
        if (p.cmd === 'publish') {
          if (p.retain || p.qos !== 1 || (!service && p.topic !== topic)) return deny()
        } else if (p.cmd === 'subscribe') {
          if (!service && p.subscriptions.some(s => s.topic !== topic + 'Ack' || s.qos !== 1)) return deny()
        } else if (!['puback','pingreq','disconnect'].includes(p.cmd)) return deny()
      }
      peer.write(mqtt.generate(p))
    } catch(e) { console.warn(e.message); close() }
  })
}).listen(1883,'0.0.0.0')
