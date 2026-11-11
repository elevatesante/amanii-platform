import { RouterProvider } from 'react-router-dom'
import router from '@/router'
import { Toaster } from '@/components/ui/Toast'

export default function App() {
  return (
    <>
      <Toaster />
      <RouterProvider router={router} />
    </>
  )
}
