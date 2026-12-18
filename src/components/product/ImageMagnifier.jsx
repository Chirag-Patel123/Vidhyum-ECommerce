import { useState, useRef } from "react";

export function ImageMagnifier({ src, alt }) {
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isHovering, setIsHovering] = useState(false);
  const containerRef = useRef(null);
  const imageRef = useRef(null);

  const handleMouseMove = (e) => {
    if (!imageRef.current) return;

    const { left, top, width, height } = imageRef.current.getBoundingClientRect();

    const rawX = ((e.clientX - left) / width) * 100;
    const rawY = ((e.clientY - top) / height) * 100;
    const x = Math.min(100, Math.max(0, rawX));
    const y = Math.min(100, Math.max(0, rawY));

    setPosition({ x, y });
  };

  return (
    <div
      ref={containerRef}
      className="relative flex h-full w-full cursor-crosshair items-center justify-center border bg-white p-4"
      onMouseEnter={() => setIsHovering(true)}
      onMouseLeave={() => setIsHovering(false)}
      onMouseMove={handleMouseMove}
    >
      {/* Base Image */}
      <img
        ref={imageRef}
        src={src}
        alt={alt}
        className="h-full w-full object-contain"
      />

      {/* The Zoomed Image Box */}
      {isHovering && (
        <div
          className="pointer-events-none absolute top-1/2 z-50 hidden h-[90%] w-[90%] -translate-y-1/2 rounded-md border border-border bg-white shadow-2xl md:block"
          style={{
            left: "calc(100% + 16px)",
            backgroundImage: `url(${src})`,
            backgroundPosition: `${position.x}% ${position.y}%`,
            backgroundSize: "250%", // Zoom level
            backgroundRepeat: "no-repeat",
          }}
        />
      )}
    </div>
  );
}