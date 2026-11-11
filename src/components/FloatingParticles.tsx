import { motion } from "framer-motion";

const FloatingParticles = () => {
  const particles = Array.from({ length: 20 }, (_, i) => ({
    id: i,
    size: Math.random() * 4 + 2,
    x: Math.random() * 100,
    y: Math.random() * 100,
    duration: Math.random() * 20 + 15,
    delay: Math.random() * 5,
    isGold: Math.random() > 0.7,
  }));

  return (
    <div className="fixed inset-0 pointer-events-none z-[1] overflow-hidden">
      {particles.map((particle) => (
        <motion.div
          key={particle.id}
          className="absolute rounded-full"
          style={{
            width: particle.size,
            height: particle.size,
            left: `${particle.x}%`,
            top: `${particle.y}%`,
            background: particle.isGold
              ? "radial-gradient(circle, hsla(43, 74%, 60%, 0.8) 0%, hsla(43, 74%, 47%, 0.4) 50%, transparent 100%)"
              : "radial-gradient(circle, hsla(220, 20%, 90%, 0.6) 0%, hsla(220, 20%, 80%, 0.2) 50%, transparent 100%)",
            boxShadow: particle.isGold
              ? "0 0 10px hsla(43, 74%, 47%, 0.5)"
              : "0 0 5px hsla(220, 20%, 90%, 0.3)",
          }}
          animate={{
            y: [0, -30, 0],
            x: [0, Math.random() * 20 - 10, 0],
            opacity: [0.3, 0.8, 0.3],
            scale: [1, 1.2, 1],
          }}
          transition={{
            duration: particle.duration,
            delay: particle.delay,
            repeat: Infinity,
            ease: "easeInOut",
          }}
        />
      ))}
    </div>
  );
};

export default FloatingParticles;
