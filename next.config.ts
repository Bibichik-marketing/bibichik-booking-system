import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers(){return [{source:'/staff/sw.js',headers:[{key:'Service-Worker-Allowed',value:'/staff'},{key:'Cache-Control',value:'no-cache, no-store, must-revalidate'},{key:'Content-Type',value:'application/javascript; charset=utf-8'}]},{source:'/staff',headers:[{key:'Cache-Control',value:'private, no-store'},{key:'X-Frame-Options',value:'DENY'}]},{source:'/:locale/status',headers:[{key:'Cache-Control',value:'no-store'},{key:'Referrer-Policy',value:'no-referrer'},{key:'X-Robots-Tag',value:'noindex, nofollow'},{key:'X-Frame-Options',value:'DENY'}]}]}
};

export default nextConfig;
