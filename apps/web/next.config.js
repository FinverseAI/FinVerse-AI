/** @type {import('next').NextConfig} */
const nextConfig = {
  async redirects() {
    return [
      {
        source: "/auth/signup",
        destination: "/auth/sign-up",
        permanent: true,
      },
      {
        source: "/auth/register",
        destination: "/auth/sign-up",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
