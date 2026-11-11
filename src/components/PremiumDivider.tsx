import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

interface PremiumDividerProps {
  className?: string;
  size?: "sm" | "md" | "lg";
  title?: string;
  animated?: boolean;
}

const PremiumDivider = ({ className, size = "md", title, animated = true }: PremiumDividerProps) => {
  const sizeClasses = {
    sm: "w-16 md:w-24",
    md: "w-28 md:w-44",
    lg: "w-40 md:w-64",
  };

  const Container = animated ? motion.div : "div";
  const animationProps = animated
    ? {
        initial: { opacity: 0, y: 10 },
        whileInView: { opacity: 1, y: 0 },
        viewport: { once: true },
        transition: { duration: 0.5 },
      }
    : {};

  if (title) {
    return (
      <Container
        {...animationProps}
        className={cn("flex items-center gap-4 my-6", className)}
      >
        <div className="h-px flex-1 bg-gradient-to-r from-transparent via-muted-foreground/20 to-muted-foreground/40" />
        <h3 className="text-sm font-medium text-muted-foreground uppercase tracking-wider whitespace-nowrap">
          {title}
        </h3>
        <div className="h-px flex-1 bg-gradient-to-l from-transparent via-muted-foreground/20 to-muted-foreground/40" />
      </Container>
    );
  }

  return (
    <Container
      {...(animated ? {
        initial: { scaleX: 0, opacity: 0 },
        whileInView: { scaleX: 1, opacity: 1 },
        viewport: { once: true },
        transition: { duration: 0.8, ease: "easeOut" },
      } : {})}
      className={cn("flex items-center justify-center gap-2 my-4", className)}
    >
      <div 
        className={cn(
          "h-px bg-gradient-to-r from-transparent via-muted-foreground/30 to-muted-foreground/50",
          sizeClasses[size]
        )} 
      />
      <div className="w-1 h-1 rotate-45 bg-primary/60" />
      <div 
        className={cn(
          "h-px bg-gradient-to-l from-transparent via-muted-foreground/30 to-muted-foreground/50",
          sizeClasses[size]
        )} 
      />
    </Container>
  );
};

export default PremiumDivider;
