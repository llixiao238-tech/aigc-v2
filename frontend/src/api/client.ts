const API_BASE = ''

export async function api<T = any>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = localStorage.getItem('token')
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  })

  if (res.status === 401) {
    localStorage.removeItem('token')
    window.location.href = '/login'
    throw new Error('Unauthorized')
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: res.statusText }))
    throw new Error(err.message || err.error || 'Request failed')
  }

  // 204 No Content 或空响应体，直接返回空对象
  if (res.status === 204 || res.headers.get('content-length') === '0') {
    return {} as T
  }
  const text = await res.text()
  if (!text) return {} as T
  return JSON.parse(text)
}

export function uploadFile(path: string, file: File, fieldName = 'file') {
  const token = localStorage.getItem('token')
  const formData = new FormData()
  formData.append(fieldName, file)
  return fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: formData,
  }).then((r) => {
    if (!r.ok) throw new Error('Upload failed')
    return r.json()
  })
}
