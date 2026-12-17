import React from 'react';
import { Link } from 'react-router-dom';

export default function Footer() {
  return (
    <footer className="border-t border-[#E5E5E5] bg-[#F8F9FA] mt-16">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 md:grid-cols-3 gap-8 text-xs">
        <div>
          <p className="font-bold text-sm tracking-tight text-black">PARTBOOK</p>
          <p className="text-[#525252] mt-2 leading-relaxed max-w-xs">
            B2B &amp; retail automobile parts platform built for mechanics, service bays, and vehicle owners with verified OEM metadata and instant GST invoicing.
          </p>
        </div>
        <div>
          <p className="font-semibold uppercase tracking-wider text-black mb-2">Customer Portal</p>
          <ul className="space-y-1.5 text-[#525252]">
            <li>
              <Link to="/" className="hover:text-black">Browse Catalog</Link>
            </li>
            <li>
              <Link to="/request-part" className="hover:text-black">Request Unavailable Part</Link>
            </li>
            <li>
              <Link to="/cart" className="hover:text-black">Shopping Cart &amp; Checkout</Link>
            </li>
            <li>
              <Link to="/dashboard" className="hover:text-black">Track Orders &amp; Invoices</Link>
            </li>
          </ul>
        </div>
        <div>
          <p className="font-semibold uppercase tracking-wider text-black mb-2">Security &amp; Compliance</p>
          <p className="text-[#525252] leading-relaxed">
            TLS Encrypted Channels &bull; AES-256-GCM Protected PII &bull; Verified GST Tax Invoices &bull; 7-Day Return &amp; Replacement Window
          </p>
        </div>
      </div>
      <div className="border-t border-[#E5E5E5] py-4 text-center text-[11px] text-[#525252]">
        &copy; {new Date().getFullYear()} Partbook Automobile Parts Platform. All rights reserved.
      </div>
    </footer>
  );
}
