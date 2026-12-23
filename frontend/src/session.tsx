import { createContext, useContext } from 'react'
import type { Role, User } from './api'
export const SessionContext = createContext<{user:User;demo:boolean;emailEnabled:boolean;switchRole:(role:Role)=>Promise<void>;logout:()=>Promise<void> }|null>(null)
export const useSession = () => {
  const session=useContext(SessionContext)
  if(!session) throw new Error('Sign in required.')
  return session
}

