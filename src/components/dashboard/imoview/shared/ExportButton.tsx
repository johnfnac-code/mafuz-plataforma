import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { Download, FileText, FileJson } from "lucide-react";
import { exportCsv, exportJson, tsTag } from "@/integrations/imoview/export";

interface ExportButtonProps {
  label?: string;
  /** Função síncrona ou async que retorna as linhas tabulares. */
  getRows: () => Array<Record<string, unknown>> | Promise<Array<Record<string, unknown>>>;
  /** Função opcional que retorna objeto JSON completo (mais detalhado). */
  getJson?: () => unknown | Promise<unknown>;
  /** Prefixo do arquivo (sem extensão). */
  filenamePrefix: string;
  disabled?: boolean;
  size?: "sm" | "default" | "lg";
}

export function ExportButton({ label = "Exportar", getRows, getJson, filenamePrefix, disabled, size = "sm" }: ExportButtonProps) {
  const handleCsv = async () => {
    const rows = await getRows();
    if (!rows?.length) return;
    exportCsv(`${filenamePrefix}-${tsTag()}.csv`, rows);
  };
  const handleJson = async () => {
    const data = getJson ? await getJson() : await getRows();
    exportJson(`${filenamePrefix}-${tsTag()}.json`, data);
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size={size} disabled={disabled} className="gap-1.5">
          <Download className="w-3.5 h-3.5" /> {label}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuLabel className="text-xs">Formato</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={handleCsv} className="gap-2 text-sm">
          <FileText className="w-3.5 h-3.5 text-muted-foreground" /> CSV (Excel)
        </DropdownMenuItem>
        <DropdownMenuItem onClick={handleJson} className="gap-2 text-sm">
          <FileJson className="w-3.5 h-3.5 text-muted-foreground" /> JSON
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default ExportButton;
