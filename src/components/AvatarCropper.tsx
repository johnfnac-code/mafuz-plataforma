import ImageCropper from "@/components/ImageCropper";

// Recorte da foto de perfil: o ImageCropper com os padrões de avatar (quadrado,
// máscara circular, 512px de saída). A mecânica de arraste/zoom/giro é a mesma
// usada pelo banner da imobiliária — ver ImageCropper.tsx.

interface AvatarCropperProps {
  /** Arquivo de imagem selecionado pelo usuário (abre o editor quando definido) */
  file: File | null;
  open: boolean;
  onCancel: () => void;
  /** Recebe o recorte final (WebP quadrado, pronto para upload) */
  onConfirm: (blob: Blob) => void;
}

const AvatarCropper = ({ file, open, onCancel, onConfirm }: AvatarCropperProps) => (
  <ImageCropper
    file={file}
    open={open}
    onCancel={onCancel}
    onConfirm={onConfirm}
    aspect={1}
    shape="circle"
    outputWidth={512}
    title="Ajustar foto de perfil"
    description="Arraste para posicionar e use o zoom para enquadrar."
  />
);

export default AvatarCropper;
