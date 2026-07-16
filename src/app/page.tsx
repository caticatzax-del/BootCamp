import Link from 'next/link';

export default function Home() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50 dark:bg-gray-900 px-4 text-center">
      <h1 className="text-5xl font-extrabold tracking-tight text-gray-900 dark:text-white mb-4">
        BootCamp Chat
      </h1>
      <p className="text-xl text-gray-600 dark:text-gray-300 mb-8 max-w-2xl">
        The ultimate communication platform designed specifically for trainers and trainees. Collaborate, share, and vote on the best resources.
      </p>
      <div className="flex space-x-4">
        <Link
          href="/login"
          className="bg-blue-600 text-white px-6 py-3 rounded-lg font-medium hover:bg-blue-700 transition-colors"
        >
          Login
        </Link>
        <Link
          href="/signup"
          className="bg-white text-blue-600 border border-blue-600 px-6 py-3 rounded-lg font-medium hover:bg-gray-50 transition-colors dark:bg-gray-800 dark:border-gray-600 dark:text-white dark:hover:bg-gray-700"
        >
          Sign Up
        </Link>
      </div>
    </div>
  );
}
