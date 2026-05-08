/**
 * @file SectionToolbar.tsx
 * @description Toolbar component with Add, Import, and Export buttons
 */

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Plus, Download, Upload, FileJson, FileSpreadsheet, ChevronDown, Filter, ChevronsUpDown, ChevronsDownUp } from "lucide-react";
import { downloadSectionsAsCSV } from "@/lib/csvSectionExporter";
import { downloadSectionsAsJSON } from "@/lib/sectionJsonExporter";
import type { Section } from "@/types/page";
import type { ImportFormat } from "../../SectionImport";

interface PageOption {
  id: number;
  slug: string;
  label: string;
}

interface SectionToolbarProps {
  sections: Section[];
  filteredCount: number;
  onAddSection: () => void;
  onOpenImport: (format: ImportFormat) => void;
  pageFilter: string;
  onPageFilterChange: (value: string) => void;
  pageOptions: PageOption[];
  allExpanded: boolean;
  onToggleExpandAll: () => void;
}

export function SectionToolbar({ 
  sections, 
  filteredCount,
  onAddSection, 
  onOpenImport,
  pageFilter,
  onPageFilterChange,
  pageOptions,
  allExpanded,
  onToggleExpandAll,
}: SectionToolbarProps) {
  return (
    <>
      {/* Header */}
      <div className="flex items-center justify-between">
        <h3 className="font-heading font-semibold text-lg">Sections</h3>
        <Button onClick={onAddSection} size="sm">
          <Plus className="h-4 w-4 mr-2" />
          Add Section
        </Button>
      </div>

      {/* Page Filter */}
      <div className="flex items-center gap-2 py-2">
        <Filter className="h-4 w-4 text-muted-foreground shrink-0" />
        <Select value={pageFilter} onValueChange={onPageFilterChange}>
          <SelectTrigger className="h-8 flex-1">
            <SelectValue placeholder="Filter by page" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Pages</SelectItem>
            <SelectItem value="main">Main Page</SelectItem>
            {pageOptions.map((page) => (
              <SelectItem key={page.slug} value={page.slug}>
                /{page.slug}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        
        {/* Expand/Collapse All Button */}
        <Button
          size="sm"
          variant="ghost"
          onClick={onToggleExpandAll}
          className="h-8 px-2"
          title={allExpanded ? "Collapse all sections" : "Expand all sections"}
          disabled={filteredCount === 0}
        >
          {allExpanded ? (
            <ChevronsDownUp className="h-4 w-4" />
          ) : (
            <ChevronsUpDown className="h-4 w-4" />
          )}
        </Button>
        
        <span className="text-xs text-muted-foreground whitespace-nowrap">
          {filteredCount === sections.length 
            ? `${sections.length} sections`
            : `${filteredCount} of ${sections.length}`
          }
        </span>
      </div>

      {/* Footer Tools */}
      <div className="text-sm text-muted-foreground pt-4 border-t space-y-3">
        <p>💡 Drag to reorder • Drop onto a section to nest it as a child</p>
        <div className="flex items-center gap-2">
          {/* Export Dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button 
                size="sm" 
                variant="ghost"
                disabled={sections.length === 0}
                className="text-muted-foreground"
              >
                <Download className="h-4 w-4 mr-2" />
                Export
                <ChevronDown className="h-3 w-3 ml-1" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem onClick={() => downloadSectionsAsJSON(sections)}>
                <FileJson className="h-4 w-4 mr-2" />
                Full Backup (JSON)
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => downloadSectionsAsCSV(sections)}>
                <FileSpreadsheet className="h-4 w-4 mr-2" />
                Spreadsheet (CSV)
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Import Dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button 
                size="sm" 
                variant="ghost"
                className="text-muted-foreground"
              >
                <Upload className="h-4 w-4 mr-2" />
                Import
                <ChevronDown className="h-3 w-3 ml-1" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem onClick={() => onOpenImport("json")}>
                <FileJson className="h-4 w-4 mr-2" />
                From JSON Backup
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onOpenImport("csv")}>
                <FileSpreadsheet className="h-4 w-4 mr-2" />
                From CSV
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </>
  );
}
