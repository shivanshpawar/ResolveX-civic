import { useEffect, useState } from 'react'

export function LocalPhoto({ file, className = 'h-full w-full object-cover' }) {
  const [src, setSrc] = useState()
  useEffect(() => {
    const url = URL.createObjectURL(file)
    setSrc(url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  return <img src={src} alt={file.name} className={className} />
}
