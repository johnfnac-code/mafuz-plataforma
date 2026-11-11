import { motion } from "framer-motion";
import { Lock, LogIn } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";

interface PhotoGateProps {
  totalPhotos: number;
}

const PhotoGate = ({ totalPhotos }: PhotoGateProps) => {
  const navigate = useNavigate();
  const remaining = totalPhotos - 3;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="col-span-full flex flex-col items-center justify-center py-12 px-6 rounded-2xl border border-border/50 bg-card/50 backdrop-blur-sm text-center"
    >
      <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mb-6">
        <Lock className="w-7 h-7 text-primary" />
      </div>
      <h3 className="font-display text-xl font-semibold text-foreground mb-2">
        +{remaining} {remaining === 1 ? "foto exclusiva" : "fotos exclusivas"}
      </h3>
      <p className="text-sm text-muted-foreground max-w-sm mb-6">
        Cadastre-se gratuitamente para ver todas as fotos, acessar o tour virtual e agendar visitas.
      </p>
      <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
        <Button
          onClick={() => navigate("/login")}
          className="btn-premium rounded-xl gap-2 w-full sm:w-auto"
        >
          <LogIn className="w-4 h-4" />
          Criar conta gratuita
        </Button>
        <Button
          variant="outline"
          onClick={() => navigate("/login")}
          className="rounded-xl w-full sm:w-auto"
        >
          Já tenho conta
        </Button>
      </div>
    </motion.div>
  );
};

export default PhotoGate;
