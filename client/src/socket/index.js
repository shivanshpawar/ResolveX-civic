import { io } from 'socket.io-client'
import { socketUrl } from '../config/runtime'

let socket = null

export const getSocket = () => {
  if (!socket)
    socket = io(socketUrl, {
      withCredentials: true,
      autoConnect: false,
      reconnectionAttempts: 5,
    })
  return socket
}
export const connectSocket = () => {
  const s = getSocket()
  if (!s.connected) s.connect()
  return s
}
export const disconnectSocket = () => {
  socket?.connected && socket.disconnect()
}
export const joinRoom = (id) => getSocket().emit('issue:join', id)
export const leaveRoom = (id) => getSocket().emit('issue:leave', id)
