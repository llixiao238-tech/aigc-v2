import { create } from 'zustand'

interface AuthState {
  isAuthed: boolean
  token: string | null
  role: string | null
  userId: number | null
  username: string | null
  /** 是否处于「必须修改初始密码」状态 */
  passwordResetRequired: boolean
  login: (payload: {
    token: string
    role: string
    userId: number
    username: string
    passwordResetRequired?: boolean
  }) => void
  clearPasswordResetRequired: () => void
  logout: () => void
}

export const isStaffRole = (role: string | null) => role === 'ADMIN' || role === 'TEACHER'

export const useAuth = create<AuthState>((set) => ({
  isAuthed: !!localStorage.getItem('token'),
  token: localStorage.getItem('token'),
  role: localStorage.getItem('role'),
  userId: localStorage.getItem('userId') ? Number(localStorage.getItem('userId')) : null,
  username: localStorage.getItem('username'),
  passwordResetRequired: localStorage.getItem('passwordResetRequired') === '1',
  login: ({ token, role, userId, username, passwordResetRequired }) => {
    localStorage.setItem('token', token)
    localStorage.setItem('role', role)
    localStorage.setItem('userId', String(userId))
    localStorage.setItem('username', username)
    localStorage.setItem('passwordResetRequired', passwordResetRequired ? '1' : '0')
    set({
      isAuthed: true,
      token,
      role,
      userId,
      username,
      passwordResetRequired: !!passwordResetRequired,
    })
  },
  clearPasswordResetRequired: () => {
    localStorage.setItem('passwordResetRequired', '0')
    set({ passwordResetRequired: false })
  },
  logout: () => {
    localStorage.removeItem('token')
    localStorage.removeItem('role')
    localStorage.removeItem('userId')
    localStorage.removeItem('username')
    localStorage.removeItem('passwordResetRequired')
    set({
      isAuthed: false,
      token: null,
      role: null,
      userId: null,
      username: null,
      passwordResetRequired: false,
    })
  },
}))
