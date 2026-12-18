// Only loaded in the synthetic API child. Observe TCP attempts before DNS.
import { Socket } from 'node:net'
const connect = Socket.prototype.connect
Socket.prototype.connect = function (...args) {
  const first = Array.isArray(args[0]) ? args[0][0] : args[0]
  const options = typeof first === 'object' ? first : {port:first,host:args[1]}
  const port = Number(options.port)
  if (options.path || options.host !== '127.0.0.1' || ![5433,6380].includes(port)) {
    console.error('unexpected-egress')
    throw Error('Blocked unexpected socket')
  }
  console.info('fixture-socket-' + port)
  return connect.apply(this,args)
}
console.info('fixture-guard-active')
