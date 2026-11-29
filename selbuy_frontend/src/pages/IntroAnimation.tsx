import { useEffect, useRef } from "react";
import { useNavigate } from "react-router";

export default function IntroAnimation() {
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handleEnded = () => {
      navigate("/welcome", { replace: true }); // یا "/" جو بھی آپ کا welcome path ہے
    };

    video.addEventListener("ended", handleEnded);

    const timeout = setTimeout(() => {
      navigate("/welcome", { replace: true });
    }, 4000); // 3.5s ویڈیو + تھوڑا بفر

    return () => {
      video.removeEventListener("ended", handleEnded);
      clearTimeout(timeout);
    };
  }, [navigate]);

  return (
    <div className="fixed inset-0 z-[9999] bg-black flex items-center justify-center overflow-hidden">
      <video
        ref={videoRef}
        src="/images/videos/bg3.mp4"
        poster="/images/logo/mainbg4.jpg"
        autoPlay
        muted
        playsInline
        className="w-full h-full object-cover"
        onError={(event) => {
          event.currentTarget.style.display = "none";
        }}
      />
      <img
        src="/images/logo/bv1.png"
        alt="Selbuy"
        className="pointer-events-none absolute z-10 w-[min(72vw,340px)] object-contain drop-shadow-2xl"
      />
    </div>
  );
}