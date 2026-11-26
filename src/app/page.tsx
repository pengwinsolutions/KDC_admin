import { redirect } from 'next/navigation'

/** The sign-in screen sends each signed-in account to its own portal. */
export default function Home() {
  redirect('/login')
}
