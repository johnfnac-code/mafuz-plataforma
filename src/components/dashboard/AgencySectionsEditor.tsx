import { useRef, useState } from "react";
import { DragDropContext, Droppable, Draggable, type DropResult } from "@hello-pangea/dnd";
import {
  GripVertical,
  Eye,
  EyeOff,
  Trash2,
  Plus,
  X,
  ChevronDown,
  ImagePlus,
  Loader2,
  Info,
  AlertTriangle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  SECTION_CATALOG,
  createSection,
  sectionMeta,
  videoEmbedUrl,
  type ProfileSection,
  type SectionData,
  type SectionType,
  type SocialLinks,
} from "@/lib/agencyProfile";

// Editor das seções do perfil público da imobiliária: ordem (drag), visibilidade
// e conteúdo. Componente controlado — quem salva é o AgencyProfileEdit, que
// grava tudo (identidade + layout) numa única atualização.

interface AgencySectionsEditorProps {
  value: ProfileSection[];
  onChange: (sections: ProfileSection[]) => void;
  // Sobe um arquivo e devolve a URL pública (ou null em caso de erro). Fica no
  // pai porque é ele que conhece o bucket e a pasta do usuário.
  uploadImage: (file: File) => Promise<string | null>;
}

const SOCIAL_FIELDS: { key: keyof SocialLinks; label: string; placeholder: string }[] = [
  { key: "instagram", label: "Instagram", placeholder: "@suaimobiliaria" },
  { key: "linkedin", label: "LinkedIn", placeholder: "sua-imobiliaria" },
  { key: "facebook", label: "Facebook", placeholder: "suaimobiliaria" },
  { key: "youtube", label: "YouTube", placeholder: "@suaimobiliaria" },
  { key: "whatsapp", label: "WhatsApp", placeholder: "(31) 99999-0000" },
];

const FieldLabel = ({ children }: { children: React.ReactNode }) => (
  <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">{children}</Label>
);

const DerivedNote = ({ source }: { source: string }) => (
  <div className="flex items-start gap-2 text-xs text-muted-foreground">
    <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
    <span>
      O conteúdo desta seção vem de <strong className="font-medium text-foreground">{source}</strong>. Aqui você
      controla apenas a posição, o título e se ela aparece.
    </span>
  </div>
);

const AgencySectionsEditor = ({ value, onChange, uploadImage }: AgencySectionsEditorProps) => {
  const [openId, setOpenId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [tagDraft, setTagDraft] = useState("");

  // Upload de foto é assíncrono e o usuário segue editando enquanto ele sobe.
  // Ler a lista pela ref (e não pela closure do render em que o upload começou)
  // evita gravar por cima do que ele digitou no meio do caminho.
  const valueRef = useRef(value);
  valueRef.current = value;

  const patchData = (id: string, data: Partial<SectionData>) =>
    onChange(valueRef.current.map((s) => (s.id === id ? { ...s, data: { ...s.data, ...data } } : s)));

  const toggleVisible = (id: string) =>
    onChange(value.map((s) => (s.id === id ? { ...s, visible: !s.visible } : s)));

  const removeSection = (id: string) => onChange(value.filter((s) => s.id !== id));

  const addSection = (type: SectionType) => {
    const s = createSection(type);
    onChange([...value, s]);
    setOpenId(s.id);
  };

  const onDragEnd = (result: DropResult) => {
    if (!result.destination || result.destination.index === result.source.index) return;
    const next = Array.from(value);
    const [moved] = next.splice(result.source.index, 1);
    next.splice(result.destination.index, 0, moved);
    onChange(next);
  };

  const handleGalleryUpload = async (id: string, files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    const imagesOf = (list: ProfileSection[]) => list.find((s) => s.id === id)?.data.images ?? [];
    const room = Math.max(0, 12 - imagesOf(valueRef.current).length);
    const uploaded: { url: string }[] = [];
    for (const file of Array.from(files).slice(0, room)) {
      const url = await uploadImage(file);
      if (url) uploaded.push({ url });
    }
    if (uploaded.length) {
      patchData(id, { images: [...imagesOf(valueRef.current), ...uploaded].slice(0, 12) });
    }
    setUploading(false);
  };

  const used = new Set(value.map((s) => s.type));
  const available = SECTION_CATALOG.filter((m) => m.repeatable || !used.has(m.type));

  const renderEditor = (s: ProfileSection) => {
    const meta = sectionMeta(s.type);

    switch (s.type) {
      case "about":
      case "team":
      case "properties":
        return <DerivedNote source={meta?.derived ?? "outra tela"} />;

      case "stats": {
        const items = s.data.stats ?? [];
        return (
          <div className="space-y-3">
            {items.map((item, i) => (
              <div key={i} className="flex gap-2 items-end">
                <div className="w-32">
                  <FieldLabel>Número</FieldLabel>
                  <Input
                    value={item.value}
                    onChange={(e) => {
                      const next = [...items];
                      next[i] = { ...item, value: e.target.value };
                      patchData(s.id, { stats: next });
                    }}
                    placeholder="+120"
                    className="mt-1 h-10 rounded-lg"
                  />
                </div>
                <div className="flex-1">
                  <FieldLabel>Rótulo</FieldLabel>
                  <Input
                    value={item.label}
                    onChange={(e) => {
                      const next = [...items];
                      next[i] = { ...item, label: e.target.value };
                      patchData(s.id, { stats: next });
                    }}
                    placeholder="Imóveis vendidos"
                    className="mt-1 h-10 rounded-lg"
                  />
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-10 w-10 shrink-0 text-muted-foreground"
                  onClick={() => patchData(s.id, { stats: items.filter((_, idx) => idx !== i) })}
                >
                  <X className="w-4 h-4" />
                </Button>
              </div>
            ))}
            {items.length < 4 && (
              <Button
                variant="outline"
                size="sm"
                className="rounded-lg gap-1.5"
                onClick={() => patchData(s.id, { stats: [...items, { label: "", value: "" }] })}
              >
                <Plus className="w-3.5 h-3.5" /> Adicionar número
              </Button>
            )}
            <p className="text-[10px] text-muted-foreground">Máximo de 4. Itens sem número ou rótulo não aparecem.</p>
          </div>
        );
      }

      case "specialties": {
        const tags = s.data.tags ?? [];
        const addTag = () => {
          const t = tagDraft.trim();
          if (!t || tags.includes(t) || tags.length >= 24) return;
          patchData(s.id, { tags: [...tags, t] });
          setTagDraft("");
        };
        return (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {tags.map((tag) => (
                <span
                  key={tag}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-none text-xs border border-border/50 bg-secondary/40 text-foreground"
                >
                  {tag}
                  <button
                    onClick={() => patchData(s.id, { tags: tags.filter((t) => t !== tag) })}
                    className="text-muted-foreground hover:text-foreground"
                    aria-label={`Remover ${tag}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <Input
                value={tagDraft}
                onChange={(e) => setTagDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addTag();
                  }
                }}
                placeholder="Ex: Lourdes, Alto padrão, Cobertura"
                className="h-10 rounded-lg"
              />
              <Button variant="outline" size="sm" className="rounded-lg shrink-0" onClick={addTag}>
                Adicionar
              </Button>
            </div>
          </div>
        );
      }

      case "gallery": {
        const images = s.data.images ?? [];
        return (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {images.map((img, i) => (
                <div key={`${img.url}-${i}`} className="space-y-1.5">
                  <div className="relative rounded-xl overflow-hidden border border-border/50 group">
                    <img src={img.url} alt="" className="w-full aspect-[4/3] object-cover" />
                    <button
                      onClick={() => patchData(s.id, { images: images.filter((_, idx) => idx !== i) })}
                      className="absolute top-1.5 right-1.5 p-1.5 rounded-full bg-background/90 text-foreground opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                      aria-label="Remover imagem"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <Input
                    value={img.caption ?? ""}
                    onChange={(e) => {
                      const next = [...images];
                      next[i] = { ...img, caption: e.target.value };
                      patchData(s.id, { images: next });
                    }}
                    placeholder="Legenda (opcional)"
                    className="h-8 rounded-lg text-xs"
                  />
                </div>
              ))}
            </div>
            {images.length < 12 && (
              <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-dashed border-border/60 text-sm text-muted-foreground cursor-pointer hover:border-primary/50 transition-colors">
                {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImagePlus className="w-4 h-4" />}
                {uploading ? "Enviando..." : "Adicionar fotos"}
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  disabled={uploading}
                  onChange={(e) => {
                    handleGalleryUpload(s.id, e.target.files);
                    e.target.value = "";
                  }}
                />
              </label>
            )}
            <p className="text-[10px] text-muted-foreground">Máximo de 12 fotos.</p>
          </div>
        );
      }

      case "video": {
        const invalid = !!s.data.url && !videoEmbedUrl(s.data.url);
        return (
          <div className="space-y-2">
            <FieldLabel>Link do vídeo</FieldLabel>
            <Input
              value={s.data.url ?? ""}
              onChange={(e) => patchData(s.id, { url: e.target.value })}
              placeholder="https://youtube.com/watch?v=..."
              className="h-10 rounded-lg"
            />
            {invalid ? (
              <p className="flex items-center gap-1.5 text-[11px] text-destructive">
                <AlertTriangle className="w-3.5 h-3.5" /> Link não reconhecido — a seção não vai aparecer.
              </p>
            ) : (
              <p className="text-[10px] text-muted-foreground">Aceitamos YouTube e Vimeo.</p>
            )}
          </div>
        );
      }

      case "testimonials": {
        const items = s.data.testimonials ?? [];
        return (
          <div className="space-y-3">
            {items.map((item, i) => (
              <div key={i} className="p-3 rounded-xl border border-border/40 bg-background/40 space-y-2">
                <div className="flex gap-2">
                  <div className="flex-1">
                    <FieldLabel>Nome</FieldLabel>
                    <Input
                      value={item.name}
                      onChange={(e) => {
                        const next = [...items];
                        next[i] = { ...item, name: e.target.value };
                        patchData(s.id, { testimonials: next });
                      }}
                      placeholder="Ana Souza"
                      className="mt-1 h-10 rounded-lg"
                    />
                  </div>
                  <div className="flex-1">
                    <FieldLabel>Contexto (opcional)</FieldLabel>
                    <Input
                      value={item.role ?? ""}
                      onChange={(e) => {
                        const next = [...items];
                        next[i] = { ...item, role: e.target.value };
                        patchData(s.id, { testimonials: next });
                      }}
                      placeholder="Comprou em Lourdes"
                      className="mt-1 h-10 rounded-lg"
                    />
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-10 w-10 shrink-0 self-end text-muted-foreground"
                    onClick={() => patchData(s.id, { testimonials: items.filter((_, idx) => idx !== i) })}
                  >
                    <X className="w-4 h-4" />
                  </Button>
                </div>
                <div>
                  <FieldLabel>Depoimento</FieldLabel>
                  <Textarea
                    value={item.text}
                    onChange={(e) => {
                      const next = [...items];
                      next[i] = { ...item, text: e.target.value };
                      patchData(s.id, { testimonials: next });
                    }}
                    placeholder="Atendimento impecável do início ao fim..."
                    className="mt-1 rounded-lg min-h-[80px]"
                  />
                </div>
              </div>
            ))}
            {items.length < 12 && (
              <Button
                variant="outline"
                size="sm"
                className="rounded-lg gap-1.5"
                onClick={() => patchData(s.id, { testimonials: [...items, { name: "", text: "" }] })}
              >
                <Plus className="w-3.5 h-3.5" /> Adicionar depoimento
              </Button>
            )}
          </div>
        );
      }

      case "awards": {
        const items = s.data.awards ?? [];
        return (
          <div className="space-y-3">
            {items.map((item, i) => (
              <div key={i} className="flex gap-2 items-end">
                <div className="flex-1">
                  <FieldLabel>Título</FieldLabel>
                  <Input
                    value={item.title}
                    onChange={(e) => {
                      const next = [...items];
                      next[i] = { ...item, title: e.target.value };
                      patchData(s.id, { awards: next });
                    }}
                    placeholder="Top 10 vendas do ano"
                    className="mt-1 h-10 rounded-lg"
                  />
                </div>
                <div className="w-40">
                  <FieldLabel>Emissor</FieldLabel>
                  <Input
                    value={item.issuer ?? ""}
                    onChange={(e) => {
                      const next = [...items];
                      next[i] = { ...item, issuer: e.target.value };
                      patchData(s.id, { awards: next });
                    }}
                    placeholder="CRECI-MG"
                    className="mt-1 h-10 rounded-lg"
                  />
                </div>
                <div className="w-24">
                  <FieldLabel>Ano</FieldLabel>
                  <Input
                    value={item.year ?? ""}
                    onChange={(e) => {
                      const next = [...items];
                      next[i] = { ...item, year: e.target.value };
                      patchData(s.id, { awards: next });
                    }}
                    placeholder="2025"
                    className="mt-1 h-10 rounded-lg"
                  />
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-10 w-10 shrink-0 text-muted-foreground"
                  onClick={() => patchData(s.id, { awards: items.filter((_, idx) => idx !== i) })}
                >
                  <X className="w-4 h-4" />
                </Button>
              </div>
            ))}
            {items.length < 12 && (
              <Button
                variant="outline"
                size="sm"
                className="rounded-lg gap-1.5"
                onClick={() => patchData(s.id, { awards: [...items, { title: "" }] })}
              >
                <Plus className="w-3.5 h-3.5" /> Adicionar certificação
              </Button>
            )}
          </div>
        );
      }

      case "socials":
        return (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {SOCIAL_FIELDS.map((f) => (
              <div key={f.key}>
                <FieldLabel>{f.label}</FieldLabel>
                <Input
                  value={s.data.links?.[f.key] ?? ""}
                  onChange={(e) => patchData(s.id, { links: { ...s.data.links, [f.key]: e.target.value } })}
                  placeholder={f.placeholder}
                  className="mt-1 h-10 rounded-lg"
                />
              </div>
            ))}
          </div>
        );

      case "text":
        return (
          <div>
            <FieldLabel>Texto</FieldLabel>
            <Textarea
              value={s.data.body ?? ""}
              onChange={(e) => patchData(s.id, { body: e.target.value })}
              placeholder="Escreva o conteúdo deste bloco..."
              className="mt-1 rounded-lg min-h-[120px]"
            />
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="space-y-4">
      <DragDropContext onDragEnd={onDragEnd}>
        <Droppable droppableId="profile-sections">
          {(dropProvided) => (
            <div ref={dropProvided.innerRef} {...dropProvided.droppableProps} className="space-y-2">
              {value.map((s, index) => {
                const meta = sectionMeta(s.type);
                const isOpen = openId === s.id;
                return (
                  <Draggable key={s.id} draggableId={s.id} index={index}>
                    {(dragProvided, snapshot) => (
                      <div
                        ref={dragProvided.innerRef}
                        {...dragProvided.draggableProps}
                        className={cn(
                          "rounded-xl border border-border/50 bg-card",
                          snapshot.isDragging && "shadow-lg border-primary/40",
                          !s.visible && "opacity-60",
                        )}
                      >
                        <div className="flex items-center gap-2 p-3">
                          <span
                            {...dragProvided.dragHandleProps}
                            className="text-muted-foreground cursor-grab active:cursor-grabbing"
                            aria-label="Reordenar seção"
                          >
                            <GripVertical className="w-4 h-4" />
                          </span>

                          <button
                            onClick={() => setOpenId(isOpen ? null : s.id)}
                            className="flex-1 flex items-center gap-2 text-left min-w-0"
                          >
                            <span className="text-sm font-medium text-foreground truncate">
                              {s.data.title || meta?.label}
                            </span>
                            {s.data.title && meta && (
                              <span className="text-[10px] uppercase tracking-wider text-muted-foreground shrink-0">
                                {meta.label}
                              </span>
                            )}
                            {!s.visible && (
                              <span className="text-[10px] uppercase tracking-wider text-muted-foreground shrink-0">
                                oculta
                              </span>
                            )}
                            <ChevronDown
                              className={cn(
                                "w-4 h-4 ml-auto shrink-0 text-muted-foreground transition-transform",
                                isOpen && "rotate-180",
                              )}
                            />
                          </button>

                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground"
                            onClick={() => toggleVisible(s.id)}
                            aria-label={s.visible ? "Ocultar seção" : "Mostrar seção"}
                          >
                            {s.visible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-destructive"
                            onClick={() => removeSection(s.id)}
                            aria-label="Remover seção"
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>

                        {isOpen && (
                          <div className="px-3 pb-4 pt-1 space-y-4 border-t border-border/40">
                            <p className="text-xs text-muted-foreground pt-3">{meta?.description}</p>
                            <div>
                              <FieldLabel>Título da seção</FieldLabel>
                              <Input
                                value={s.data.title ?? ""}
                                onChange={(e) => patchData(s.id, { title: e.target.value })}
                                placeholder={meta?.defaultTitle || "Título do bloco"}
                                className="mt-1 h-10 rounded-lg"
                              />
                            </div>
                            {renderEditor(s)}
                          </div>
                        )}
                      </div>
                    )}
                  </Draggable>
                );
              })}
              {dropProvided.placeholder}
            </div>
          )}
        </Droppable>
      </DragDropContext>

      {available.length > 0 && (
        <div className="pt-1">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2">Adicionar seção</p>
          <div className="flex flex-wrap gap-2">
            {available.map((m) => (
              <Button
                key={m.type}
                variant="outline"
                size="sm"
                className="rounded-full gap-1.5"
                onClick={() => addSection(m.type)}
              >
                <Plus className="w-3.5 h-3.5" /> {m.label}
              </Button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default AgencySectionsEditor;
