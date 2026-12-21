import './globals.css'
export const metadata = {
  title: 'Forma · 身体与目标',
  description: '五步了解你的身体数据和目标差距。使用虚构资料体验模拟解锁。',
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  )
}
