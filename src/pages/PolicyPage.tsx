import React from 'react';
import { Mail, ArrowLeft } from 'lucide-react';
import { useStore } from '../context/StoreContext';

interface PolicyPageProps {
  slug: 'about' | 'contact' | 'faq' | 'terms' | 'privacy' | 'shipping' | 'cancellation' | 'returns';
}

export const PolicyPage: React.FC<PolicyPageProps> = ({ slug }) => {
  const { storeSettings, navigate } = useStore();
  const email = storeSettings.supportEmail;

  const contentMap: Record<PolicyPageProps['slug'], { title: string; body: React.ReactNode }> = {
    about: {
      title: 'About Myntrazon',
      body: (
        <div className="space-y-5 text-sm text-zinc-700 leading-relaxed">
          <p>
            Myntrazon is an independent Indian online fashion, ethnic wear, home living, kids, beauty, and streetwear marketplace built around clean editorial discovery and transparent online payments.
          </p>
          <p>
            Every product listed on Myntrazon carries its own dedicated UPI payment QR code tied directly to that product record. We do not offer Cash On Delivery, ensuring verified online ordering and clear transaction tracking for every customer.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
            <div className="border border-zinc-200 bg-zinc-50 p-4">
              <h2 className="font-semibold text-zinc-900 mb-1">Curated Multi-Category</h2>
              <p className="text-xs text-zinc-600 leading-relaxed">
                Thoughtfully selected apparel, footwear, handbags, jewellery, home essentials, and botanical beauty across India.
              </p>
            </div>
            <div className="border border-zinc-200 bg-zinc-50 p-4">
              <h2 className="font-semibold text-zinc-900 mb-1">Manual Payment Review</h2>
              <p className="text-xs text-zinc-600 leading-relaxed">
                Every UPI screenshot and UTR reference is reviewed manually before confirmation so orders stay accurate and protected.
              </p>
            </div>
            <div className="border border-zinc-200 bg-zinc-50 p-4">
              <h2 className="font-semibold text-zinc-900 mb-1">Official Email Support</h2>
              <p className="text-xs text-zinc-600 leading-relaxed">
                Reach us anytime via real-time live chat or write to{' '}
                <a href={`mailto:${email}`} className="font-semibold text-zinc-900 underline underline-offset-2 break-all">
                  {email}
                </a>
                .
              </p>
            </div>
          </div>
        </div>
      ),
    },
    contact: {
      title: 'Contact Us',
      body: (
        <div className="space-y-6 text-sm text-zinc-700 leading-relaxed">
          <p>
            Myntrazon provides customer support exclusively through our official email address and real-time website live chat. We do not publish telephone, mobile, or WhatsApp helpline numbers.
          </p>

          <div className="border border-zinc-200 bg-zinc-50 p-6 space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Official Support Email Address
            </p>
            <a
              href={`mailto:${email}`}
              className="inline-flex items-center gap-2.5 text-lg font-semibold text-zinc-900 hover:text-rose-600 transition-colors break-all"
            >
              <Mail className="w-5 h-5 text-rose-600 shrink-0" />
              {email}
            </a>
            <p className="text-xs text-zinc-500 pt-1">
              Click the email address above to open your mail app directly.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
            <div className="border border-zinc-200 p-5">
              <h2 className="font-semibold text-zinc-900 mb-1.5">Order-Related Support</h2>
              <p className="text-xs text-zinc-600 leading-relaxed">
                Include your Order ID (e.g. MZN-2026-XXXXX) and UPI Transaction ID / UTR number when emailing about payment verification, shipping updates, or cancellations.
              </p>
            </div>
            <div className="border border-zinc-200 p-5">
              <h2 className="font-semibold text-zinc-900 mb-1.5">Business Enquiries</h2>
              <p className="text-xs text-zinc-600 leading-relaxed">
                For brand collaborations, vendor inquiries, and media partnerships, please write directly to{' '}
                <a href={`mailto:${email}`} className="font-medium text-zinc-900 underline underline-offset-2">
                  {email}
                </a>
                .
              </p>
            </div>
          </div>
        </div>
      ),
    },
    faq: {
      title: 'Frequently Asked Questions',
      body: (
        <div className="space-y-5 text-sm text-zinc-700 leading-relaxed">
          <div>
            <h2 className="font-semibold text-zinc-900">How does Direct UPI Payment work?</h2>
            <p className="mt-1">On the checkout page, click <strong>Pay Now</strong> to open your mobile UPI app with the merchant UPI ID, exact payable amount (including shipping charges), and transaction reference pre-filled.</p>
          </div>
          <div>
            <h2 className="font-semibold text-zinc-900">Is Cash On Delivery (COD) available?</h2>
            <p className="mt-1">No. Myntrazon accepts Direct UPI online payments only. Cash On Delivery is not available on any product.</p>
          </div>
          <div>
            <h2 className="font-semibold text-zinc-900">When will my order be marked as paid?</h2>
            <p className="mt-1">Right after submission, your order status is <strong>Payment Verification Pending</strong>. Our team manually verifies your screenshot or UTR transaction ID before updating the status to <strong>Payment Verified</strong> and <strong>Order Confirmed</strong>.</p>
          </div>
          <div>
            <h2 className="font-semibold text-zinc-900">How do I contact customer support?</h2>
            <p className="mt-1">
              Use the floating Live Chat widget at the bottom-right corner or email{' '}
              <a href={`mailto:${email}`} className="font-semibold text-zinc-900 underline underline-offset-2">
                {email}
              </a>
              .
            </p>
          </div>
        </div>
      ),
    },
    terms: {
      title: 'Terms & Conditions',
      body: (
        <div className="space-y-4 text-sm text-zinc-700 leading-relaxed">
          <p>By accessing or placing an order on Myntrazon, you agree to provide accurate delivery details and submit genuine online payment verification information.</p>
          <p>All orders remain in <strong>Payment Verification Pending</strong> status until manually validated by our administrator. Fraudulent screenshots or invalid transaction IDs may result in immediate order rejection.</p>
          <p>Product prices, availability, and QR payment records are maintained by the store administrator and may be updated prior to order placement.</p>
        </div>
      ),
    },
    privacy: {
      title: 'Privacy Policy',
      body: (
        <div className="space-y-4 text-sm text-zinc-700 leading-relaxed">
          <p>Your account profile, saved delivery addresses, order history, payment screenshots, and support messages are strictly isolated so only you and authorized Myntrazon administrators can access them.</p>
          <p>We never sell personal contact information or share customer payment proofs with third parties.</p>
          <p>
            For privacy or data removal requests, email{' '}
            <a href={`mailto:${email}`} className="font-semibold text-zinc-900 underline underline-offset-2">
              {email}
            </a>
            .
          </p>
        </div>
      ),
    },
    shipping: {
      title: 'Shipping Policy',
      body: (
        <div className="space-y-4 text-sm text-zinc-700 leading-relaxed">
          <p>Orders move to <strong>Processing</strong> once payment is verified by our team. Typical dispatch occurs within 24–48 business hours of order confirmation.</p>
          <p>Estimated delivery across India is 4–7 business days depending on your PIN code. Track every stage—from Processing to Shipped, Out for Delivery, and Delivered—inside your Myntrazon account.</p>
        </div>
      ),
    },
    cancellation: {
      title: 'Cancellation Policy',
      body: (
        <div className="space-y-4 text-sm text-zinc-700 leading-relaxed">
          <p>Customers may cancel an order directly from their Account Orders page while its status is still <strong>Payment Verification Pending</strong>.</p>
          <p>
            For cancellation requests after payment verification, please email{' '}
            <a href={`mailto:${email}`} className="font-semibold text-zinc-900 underline underline-offset-2">
              {email}
            </a>{' '}
            with your Order ID before dispatch.
          </p>
        </div>
      ),
    },
    returns: {
      title: 'Return & Refund Policy',
      body: (
        <div className="space-y-4 text-sm text-zinc-700 leading-relaxed">
          <p>If an item arrives damaged, defective, or incorrect, email us within 5 days of delivery at{' '}
            <a href={`mailto:${email}`} className="font-semibold text-zinc-900 underline underline-offset-2">
              {email}
            </a>{' '}
            with your Order ID and photographs.
          </p>
          <p>Approved refunds are processed to the original UPI payment source within 5–7 business days after inspection.</p>
        </div>
      ),
    },
  };

  const docData = contentMap[slug];

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <button
        type="button"
        onClick={() => navigate({ page: 'home' })}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-900 mb-6 cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        Back to Home
      </button>
      <h1 className="font-display text-3xl font-semibold text-zinc-900 pb-5 border-b border-zinc-200 mb-7">
        {docData.title}
      </h1>
      {docData.body}
    </div>
  );
};
