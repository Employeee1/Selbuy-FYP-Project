import React from "react";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <main className="auth-premium-shell">
      <style>{`
        .auth-premium-shell{
          --auth-primary:#1d63e9;
          --auth-deep:#073c98;
          position:relative;min-height:100vh;display:grid;place-items:center;
          overflow:hidden;padding:32px 18px;
          isolation:isolate;
          background:
            radial-gradient(circle at 18% 25%,rgba(99,179,255,.28),transparent 24rem),
            radial-gradient(circle at 82% 72%,rgba(60,141,246,.24),transparent 24rem),
            linear-gradient(135deg,#082b62 0%,#0b57be 48%,#082f72 100%);
        }
        .auth-premium-shell::before{
          content:"";position:absolute;inset:-20%;z-index:-2;
          background:
            repeating-radial-gradient(ellipse at 12% 40%,rgba(92,176,255,.12) 0 45px,transparent 46px 88px),
            repeating-radial-gradient(ellipse at 92% 70%,rgba(39,125,232,.18) 0 58px,transparent 59px 105px);
          transform:rotate(-7deg);filter:blur(.2px);
        }
        .auth-premium-shell::after{
          content:"";position:absolute;z-index:-1;inset:0;
          background:linear-gradient(90deg,rgba(3,31,79,.18),transparent 30%,transparent 70%,rgba(3,31,79,.16));
        }
        .auth-floating{
          position:absolute;border-radius:999px;pointer-events:none;filter:blur(.1px);
          background:linear-gradient(145deg,rgba(116,190,255,.62),rgba(20,96,194,.22));
          box-shadow:inset 16px 16px 32px rgba(255,255,255,.08),16px 26px 44px rgba(3,38,91,.32);
          animation:authFloat 8s ease-in-out infinite;
        }
        .auth-floating.one{width:210px;height:210px;left:-70px;top:7%;border-radius:54% 46% 62% 38%}
        .auth-floating.two{width:360px;height:360px;right:-150px;bottom:-120px;border-radius:42% 58% 48% 52%;animation-delay:-3s}
        .auth-floating.three{width:120px;height:120px;right:12%;top:-55px;border-radius:40% 60% 38% 62%;animation-delay:-5s}
        .auth-grid-card{
          position:relative;z-index:10;width:min(440px,calc(100vw - 36px));
          max-height:calc(100vh - 64px);overflow-y:auto;
          border:1px solid rgba(255,255,255,.28);
          border-radius:26px;
          background:linear-gradient(145deg,rgba(17,94,190,.86),rgba(8,67,150,.76));
          box-shadow:0 28px 80px rgba(2,27,67,.48),inset 0 1px 0 rgba(255,255,255,.12);
          backdrop-filter:blur(22px);-webkit-backdrop-filter:blur(22px);
          padding:28px;
          scrollbar-width:thin;
        }
        .auth-grid-card.signup-card{width:min(520px,calc(100vw - 36px))}
        .auth-grid-card::-webkit-scrollbar{width:5px}
        .auth-grid-card::-webkit-scrollbar-thumb{background:rgba(255,255,255,.18);border-radius:999px}
        .auth-brand-logo{
          display:block;width:138px;height:62px;object-fit:contain;object-position:center;
          margin:-4px auto 10px;padding:7px 10px;
          border-radius:10px;background:rgba(255,255,255,.96);
          box-shadow:0 10px 22px rgba(2,27,67,.18);
        }
        .auth-title{margin:0;color:#fff;font-size:22px;line-height:1.2;font-weight:800;letter-spacing:-.02em}
        .auth-subtitle{margin:7px 0 0;color:rgba(231,241,255,.78);font-size:13px;line-height:1.55}
        .auth-field-label{display:block;margin-bottom:7px;color:rgba(245,249,255,.92);font-size:12px;font-weight:700}
        .auth-input{
          width:100%;height:46px;border-radius:11px;border:1px solid rgba(255,255,255,.12);
          background:rgba(255,255,255,.96);color:#10203b;outline:none;
          padding:0 13px;font-size:13px;
          box-shadow:0 8px 22px rgba(2,39,93,.12);
          transition:border-color .2s ease,box-shadow .2s ease,transform .2s ease;
        }
        .auth-input:focus{border-color:#91c5ff;box-shadow:0 0 0 4px rgba(145,197,255,.18),0 10px 24px rgba(2,39,93,.16)}
        .auth-input::placeholder{color:#9aa8ba}
        .auth-select{appearance:auto}
        .auth-password-eye{
          position:absolute;right:12px;top:50%;transform:translateY(-50%);
          display:grid;place-items:center;width:28px;height:28px;border:0;background:transparent;color:#718096;cursor:pointer
        }
        .auth-primary-button{
          width:100%;height:46px;border:0;border-radius:11px;
          display:inline-flex;align-items:center;justify-content:center;
          color:#fff;background:linear-gradient(135deg,#1649a6,#082f78);
          font-size:13px;font-weight:800;
          box-shadow:0 12px 26px rgba(3,37,88,.32);
          transition:transform .22s ease,box-shadow .22s ease,filter .22s ease;
        }
        .auth-primary-button:hover:not(:disabled){transform:translateY(-2px);box-shadow:0 16px 32px rgba(3,37,88,.38);filter:brightness(1.08)}
        .auth-primary-button:disabled{opacity:.68;cursor:not-allowed}
        .auth-link{color:#d9eaff;text-decoration:none;font-size:12px;font-weight:700}
        .auth-link:hover{text-decoration:underline;color:#fff}
        .auth-muted{color:rgba(235,243,255,.76)}
        .auth-check{
          width:18px;height:18px;accent-color:#1649a6;cursor:pointer
        }
        .auth-notice{
          margin-top:12px;border:1px solid rgba(253,186,116,.36);border-radius:10px;
          background:rgba(251,191,36,.12);color:#fff4d6;padding:9px 10px;font-size:12px
        }
        @keyframes authFloat{0%,100%{transform:translate3d(0,0,0) rotate(0deg)}50%{transform:translate3d(12px,-18px,0) rotate(5deg)}}
        @media(max-width:640px){
          .auth-premium-shell{padding:18px 12px;align-items:center}
          .auth-grid-card,.auth-grid-card.signup-card{width:min(100%,440px);max-height:calc(100vh - 36px);padding:22px 18px;border-radius:22px}
          .auth-floating.one{width:150px;height:150px;left:-82px}
          .auth-floating.two{width:220px;height:220px;right:-120px}
          .auth-floating.three{display:none}
          .auth-brand-logo{width:120px;height:54px}
        }
        @media(prefers-reduced-motion:reduce){.auth-floating{animation:none}}
      `}</style>
      <span className="auth-floating one" />
      <span className="auth-floating two" />
      <span className="auth-floating three" />
      {children}
    </main>
  );
}