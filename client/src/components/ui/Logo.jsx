const src = import.meta.env.PROD ? '/logo.webp' : '/src/assets/Logo.avif'

export default function Logo({ size = 32, alt = '', loading }) {
  return (
    <img
      src={src}
      width={size}
      height={size}
      alt={alt}
      className="h-full w-full"
      loading={loading}
    />
  )
}
