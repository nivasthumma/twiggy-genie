const api = process.env.TWIGGY_API_ORIGIN || "http://127.0.0.1:3001";
export default {
  devIndicators: false,
  poweredByHeader: false,
  async rewrites() {
    return [
      { source: "/api/:path*", destination: api + "/api/:path*" },
      { source: "/mcp", destination: api + "/mcp" },
    ];
  },
};
