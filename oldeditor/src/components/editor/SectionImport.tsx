/**
 * @file SectionImport.tsx
 * @description Dialog component for importing sections from CSV or JSON files
 */

import { useState, useCallback } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { 
  Upload, 
  Download, 
  FileText, 
  AlertCircle, 
  CheckCircle2, 
  XCircle,
  AlertTriangle,
  SkipForward,
  Lightbulb,
  FileJson,
  FileSpreadsheet
} from "lucide-react";
import { parseCSVFile, type ParseResult, type RowError, type RowWarning, VALID_TYPES } from "@/lib/csv";
import { parseJSONFile, type JsonParseResult } from "@/lib/sectionJsonParser";
import type { Section } from "@/types/page";
import { toast } from "@/hooks/public/use-toast";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

export type ImportFormat = "csv" | "json";

interface SectionImportProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImport: (sections: Section[]) => void;
  existingSectionCount: number;
  format: ImportFormat;
}

export const SectionImport = ({ 
  open, 
  onOpenChange, 
  onImport, 
  existingSectionCount,
  format 
}: SectionImportProps) => {
  const [csvParseResult, setCsvParseResult] = useState<ParseResult | null>(null);
  const [jsonParseResult, setJsonParseResult] = useState<JsonParseResult | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [showErrorDetails, setShowErrorDetails] = useState(true);

  const isJSON = format === "json";
  const parseResult = isJSON ? jsonParseResult : csvParseResult;
  const sections = parseResult?.sections || [];

  const handleFile = useCallback(async (file: File) => {
    const expectedExt = isJSON ? ".json" : ".csv";
    
    if (!file.name.toLowerCase().endsWith(expectedExt)) {
      toast({
        title: "Invalid file type",
        description: `Please upload a ${expectedExt.toUpperCase().slice(1)} file`,
        variant: "destructive",
      });
      return;
    }

    setFileName(file.name);

    try {
      const startingId = Date.now() + existingSectionCount;

      if (isJSON) {
        const result = await parseJSONFile(file);
        const sectionsWithUniqueIds = result.sections.map((s, i) => ({
          ...s,
          id: startingId + i,
          sort_order: existingSectionCount + i,
        }));
        setJsonParseResult({ ...result, sections: sectionsWithUniqueIds });
        setCsvParseResult(null);
      } else {
        const result = await parseCSVFile(file);
        const sectionsWithUniqueIds = result.sections.map((s, i) => ({
          ...s,
          id: startingId + i,
          sort_order: existingSectionCount + i,
        }));
        setCsvParseResult({ ...result, sections: sectionsWithUniqueIds });
        setJsonParseResult(null);
      }
    } catch (error) {
      toast({
        title: `Failed to parse ${format.toUpperCase()}`,
        description: error instanceof Error ? error.message : "Unknown error",
        variant: "destructive",
      });
    }
  }, [existingSectionCount, format, isJSON]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  }, [handleFile]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const handleFileInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
  }, [handleFile]);

  const handleImport = () => {
    if (sections.length > 0) {
      onImport(sections);
      toast({
        title: "Sections imported",
        description: `Successfully imported ${sections.length} section${sections.length > 1 ? "s" : ""}`,
      });
      handleClose();
    }
  };

  const handleClose = () => {
    setCsvParseResult(null);
    setJsonParseResult(null);
    setFileName(null);
    setShowErrorDetails(true);
    onOpenChange(false);
  };

  const downloadTemplate = () => {
    const templateContent = `# SDC Section Import Template - Complete Reference
# ================================================
# Columns: type, label, layout, content, extra1, extra2, extra3
#
# LAYOUTS: card | card-half | full-width
#
# ============ SECTION TYPE REFERENCE ============
#
# CONTENT SECTIONS
# about:        content=rich text description
# highlights:   content=comma-separated feature items
# info:         content=Q1, extra1=A1, extra2=Q2, extra3=A2 (FAQ accordion)
# attributes:   content=comma-separated badge labels
#
# MEDIA SECTIONS  
# gallery:      content=comma-separated image URLs
# video:        content=video URL, extra1=type (youtube|vimeo|upload), extra2=caption
# image:        content=image URL, extra1=alt text, extra2=caption
#
# VENUE SECTIONS
# location:     content=venue name, extra1=street address, extra2=city, extra3=country
# details:      content=dance styles (comma-sep), extra1=instructors, extra2=DJs, extra3=dress code
#
# COMMERCE SECTIONS
# testimonials: content=quote, extra1=author name, extra2=author title or photo URL, extra3=rating (1-5)
# pricing:      content=tier name, extra1=price, extra2=comma-separated features, extra3=CTA button text
# form:         content=form title, extra1=submit button text, extra2=success message
# downloads:    content=file URL, extra1=display name, extra2=description
#
# ACTION SECTIONS
# button:       content=button label, extra1=target URL, extra2=type (url|whatsapp|scroll), extra3=style (primary|outline|secondary)
# links:        content=link label, extra1=URL or target, extra2=type (url|whatsapp|scroll)
#
# EMBED SECTIONS
# html_block:   content=raw HTML code
# script:       content=script URL or inline code, extra1=type (external|inline)
#
# ================================================
# TIP: Wrap content with commas in quotes: "item1,item2,item3"
# TIP: Use card-half for side-by-side layouts on desktop
# ================================================

type,label,layout,content,extra1,extra2,extra3

# === CONTENT SECTIONS ===
about,About Us,card,"We are a dance studio bringing joy to the community since 2015. Our mission is to share the love of dance with everyone, regardless of age or experience level.",,,
about,Our Story,card-half,"Founded by professional dancers, we've grown from a small studio to the city's premier dance destination.",,,
highlights,Why Choose Us,card,"Professional certified instructors,Beginner-friendly environment,All dance styles welcome,Flexible scheduling,Air-conditioned studios",,,
highlights,What We Offer,card-half,"Private lessons,Group classes,Wedding choreography,Corporate events,Kids programs",,,
info,FAQ,card,What should I wear?,Comfortable clothes and dance shoes. We recommend bringing water and a towel.,Do I need experience?,No! We welcome all levels from complete beginners to advanced dancers.
info,More Questions,card,How do I book a class?,You can book online through our website or call us directly.,What's your cancellation policy?,We require 24 hours notice for cancellations.
attributes,Studio Features,card,"Air Conditioned,Free Parking,Wheelchair Accessible,Changing Rooms,Lockers Available,Water Station",,,

# === MEDIA SECTIONS ===
gallery,Photo Gallery,full-width,"https://images.unsplash.com/photo-1504609773096-104ff2c73ba4,https://images.unsplash.com/photo-1547153760-18fc86324498,https://images.unsplash.com/photo-1518834107812-67b0b7c58434",,,
video,Watch Our Performance,card,https://www.youtube.com/watch?v=dQw4w9WgXcQ,youtube,Our annual showcase performance 2024
video,Studio Tour,card-half,https://vimeo.com/123456789,vimeo,Take a virtual tour of our facilities
image,Featured Photo,card-half,https://images.unsplash.com/photo-1504609773096-104ff2c73ba4,Dancers performing at our studio,From the Summer Festival 2024
image,Our Team,card,https://images.unsplash.com/photo-1547153760-18fc86324498,Professional dance instructors,Meet our amazing team

# === VENUE SECTIONS ===
location,Find Us,card,Dance Central Studio,123 Main Street,New York,USA
location,Second Location,card-half,Dance Central West,456 Oak Avenue,Los Angeles,USA
details,Event Details,card,"Salsa,Bachata,Kizomba,Merengue","Maria Garcia,John Smith,Carlos Rodriguez","DJ Mambo,DJ Luna",Smart casual - no sneakers

# === COMMERCE SECTIONS ===
testimonials,What People Say,card,"This studio changed my life! The instructors are patient and skilled. I went from having two left feet to dancing with confidence.",Sarah M.,Dance Student,5
testimonials,Student Reviews,card,"Best dance school in the city! I've been taking classes here for 2 years and the improvement is incredible.",Mike Johnson,Wedding Prep Student,5
testimonials,Happy Customers,card-half,"Amazing atmosphere and wonderful instructors. Highly recommend for anyone wanting to learn!",Emily Chen,Beginner Dancer,4
pricing,Drop-In Classes,card,Single Class,$25,"One class,No commitment,Book anytime,All levels welcome",Book Now
pricing,Monthly Membership,card,Unlimited Monthly,$149,"Unlimited classes,Priority booking,Free guest passes,10% merchandise discount",Subscribe
pricing,Private Lessons,card-half,1-on-1 Training,$75/hour,"Personalized instruction,Flexible scheduling,Custom choreography,Video recordings included",Book Private
form,Contact Us,card,Get in Touch,Send Message,Thanks! We'll get back to you within 24 hours.
form,Newsletter Signup,card-half,Stay Updated,Subscribe,Welcome to our newsletter!
downloads,Resources,card,https://example.com/schedule.pdf,Weekly Class Schedule,Download our complete class timetable
downloads,Dance Guide,card-half,https://example.com/guide.pdf,Beginner's Guide,Everything you need to know to get started

# === ACTION SECTIONS ===
button,Book a Class,card,Start Your Dance Journey,https://booking.example.com,url,primary
button,WhatsApp Us,card-half,Chat With Us,+1234567890,whatsapp,outline
button,Learn More,card-half,View Our Classes,classes-section,scroll,secondary
links,Social Media,card,Instagram,https://instagram.com/dancestudio,url,
links,Quick Links,card,Facebook,https://facebook.com/dancestudio,url,
links,Contact Options,card,WhatsApp,+1234567890,whatsapp,

# === EMBED SECTIONS ===
html_block,Custom Content,full-width,"<div style='text-align:center;padding:20px;'><h3>Special Announcement</h3><p>Summer classes now open for registration!</p></div>",,,
script,Analytics,card,https://example.com/tracking.js,external,`;

    const blob = new Blob([templateContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "sections-template.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  // CSV-specific helpers
  const getErrorIcon = (errorType: RowError['errorType']) => {
    switch (errorType) {
      case 'missing_field':
        return <XCircle className="h-4 w-4 text-destructive" />;
      case 'invalid_type':
      case 'invalid_layout':
        return <AlertCircle className="h-4 w-4 text-destructive" />;
      default:
        return <AlertCircle className="h-4 w-4 text-destructive" />;
    }
  };

  const getErrorLabel = (errorType: RowError['errorType']) => {
    switch (errorType) {
      case 'missing_field':
        return 'Missing Field';
      case 'invalid_type':
        return 'Invalid Type';
      case 'invalid_layout':
        return 'Invalid Layout';
      default:
        return 'Error';
    }
  };

  const getWarningsForRow = (rowNumber: number): RowWarning[] => {
    if (!csvParseResult) return [];
    return csvParseResult.warnings.filter(w => w.rowNumber === rowNumber);
  };

  const rowsWithWarnings = csvParseResult?.sections.filter((_, index) => {
    const rowNumber = index + 2;
    return getWarningsForRow(rowNumber).length > 0;
  }).length || 0;

  const fileExtension = isJSON ? ".json" : ".csv";
  const acceptType = isJSON ? ".json" : ".csv";
  const FormatIcon = isJSON ? FileJson : FileSpreadsheet;

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FormatIcon className="h-5 w-5" />
            {isJSON ? "Restore from JSON Backup" : "Import Sections from CSV"}
          </DialogTitle>
          <DialogDescription>
            {isJSON 
              ? "Upload a JSON backup file to restore all sections with complete data."
              : "Upload a CSV file to bulk-create sections. Download the template for the correct format."
            }
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 flex-1 overflow-hidden flex flex-col">
          {/* Template Download (CSV only) */}
          {!isJSON && (
            <Button variant="outline" onClick={downloadTemplate} className="w-full">
              <Download className="h-4 w-4 mr-2" />
              Download CSV Template
            </Button>
          )}

          {/* JSON format info */}
          {isJSON && !jsonParseResult && (
            <Card className="p-4 bg-muted/30">
              <p className="text-sm text-muted-foreground">
                JSON backups preserve all section data including rich text, gallery metadata, 
                navigation settings, backgrounds, and dividers. Use this for complete backup/restore.
              </p>
            </Card>
          )}

          {/* Drop Zone */}
          <div
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            className={`
              border-2 border-dashed rounded-lg p-8 text-center transition-colors cursor-pointer
              ${isDragging ? "border-primary bg-primary/5" : "border-muted-foreground/25 hover:border-primary/50"}
            `}
            onClick={() => document.getElementById("section-file-input")?.click()}
          >
            <input
              id="section-file-input"
              type="file"
              accept={acceptType}
              onChange={handleFileInput}
              className="hidden"
            />
            <Upload className="h-10 w-10 mx-auto mb-3 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              {fileName ? (
                <span className="flex items-center justify-center gap-2">
                  <FileText className="h-4 w-4" />
                  {fileName}
                </span>
              ) : (
                <>Drop {fileExtension.toUpperCase()} file here or <span className="text-primary underline">click to browse</span></>
              )}
            </p>
          </div>

          {/* JSON Import Summary */}
          {isJSON && jsonParseResult && (
            <Card className="p-4 bg-muted/30">
              <h4 className="font-medium mb-3 text-sm">Import Summary</h4>
              <div className="grid grid-cols-2 gap-2 text-sm">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-green-600" />
                  <span>{jsonParseResult.sections.length} sections found</span>
                </div>
                {jsonParseResult.errors.length > 0 && (
                  <div className="flex items-center gap-2">
                    <XCircle className="h-4 w-4 text-destructive" />
                    <span>{jsonParseResult.errors.length} validation errors</span>
                  </div>
                )}
                {jsonParseResult.importVersion && (
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <FileJson className="h-4 w-4" />
                    <span>Export v{jsonParseResult.importVersion}</span>
                  </div>
                )}
                {jsonParseResult.exportDate && (
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <span>Exported: {new Date(jsonParseResult.exportDate).toLocaleDateString()}</span>
                  </div>
                )}
              </div>
            </Card>
          )}

          {/* JSON Errors */}
          {isJSON && jsonParseResult && jsonParseResult.errors.length > 0 && (
            <Card className="p-3 border-destructive/30 bg-destructive/5">
              <div className="flex items-start gap-2">
                <XCircle className="h-4 w-4 text-destructive flex-shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-medium text-sm text-destructive">Validation Errors</p>
                  <ul className="text-xs text-destructive/80 space-y-0.5">
                    {jsonParseResult.errors.map((error, i) => (
                      <li key={i}>{error}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </Card>
          )}

          {/* CSV Import Summary */}
          {!isJSON && csvParseResult && (
            <Card className="p-4 bg-muted/30">
              <h4 className="font-medium mb-3 text-sm">Import Summary</h4>
              <div className="grid grid-cols-2 gap-2 text-sm">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-green-600" />
                  <span>{csvParseResult.successfulRows} rows parsed successfully</span>
                </div>
                {csvParseResult.errors.length > 0 && (
                  <div className="flex items-center gap-2">
                    <XCircle className="h-4 w-4 text-destructive" />
                    <span>{csvParseResult.errors.length} rows failed</span>
                  </div>
                )}
                {rowsWithWarnings > 0 && (
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-yellow-600" />
                    <span>{rowsWithWarnings} rows have warnings</span>
                  </div>
                )}
                {csvParseResult.skippedRows > 0 && (
                  <div className="flex items-center gap-2">
                    <SkipForward className="h-4 w-4 text-muted-foreground" />
                    <span>{csvParseResult.skippedRows} empty rows skipped</span>
                  </div>
                )}
              </div>
            </Card>
          )}

          {/* CSV Detailed Errors */}
          {!isJSON && csvParseResult && csvParseResult.errors.length > 0 && (
            <Collapsible open={showErrorDetails} onOpenChange={setShowErrorDetails}>
              <CollapsibleTrigger asChild>
                <Button variant="ghost" className="w-full justify-between px-4 py-2 h-auto">
                  <div className="flex items-center gap-2">
                    <XCircle className="h-4 w-4 text-destructive" />
                    <span className="font-medium text-destructive">
                      {csvParseResult.errors.length} Error{csvParseResult.errors.length > 1 ? 's' : ''} - Click to {showErrorDetails ? 'hide' : 'show'} details
                    </span>
                  </div>
                </Button>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <ScrollArea className="max-h-48">
                  <div className="space-y-2 p-2">
                    {csvParseResult.errors.map((error, i) => (
                      <Card key={i} className="p-3 border-destructive/30 bg-destructive/5">
                        <div className="flex items-start gap-2">
                          {getErrorIcon(error.errorType)}
                          <div className="flex-1 space-y-1">
                            <div className="flex items-center gap-2">
                              <Badge variant="destructive" className="text-xs">
                                Row {error.rowNumber}
                              </Badge>
                              <Badge variant="outline" className="text-xs">
                                {getErrorLabel(error.errorType)}
                              </Badge>
                            </div>
                            <p className="text-sm font-medium">{error.message}</p>
                            {error.rowData.type && (
                              <p className="text-xs text-muted-foreground">
                                Your value: <code className="bg-muted px-1 rounded">"{error.rowData.type}"</code>
                                {error.rowData.label && (
                                  <> for section labeled <code className="bg-muted px-1 rounded">"{error.rowData.label}"</code></>
                                )}
                              </p>
                            )}
                            {error.suggestion && (
                              <div className="flex items-start gap-1 text-xs text-primary mt-1">
                                <Lightbulb className="h-3 w-3 mt-0.5 flex-shrink-0" />
                                <span>{error.suggestion}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </Card>
                    ))}
                  </div>
                </ScrollArea>
              </CollapsibleContent>
            </Collapsible>
          )}

          {/* CSV Warnings */}
          {!isJSON && csvParseResult && csvParseResult.warnings.length > 0 && (
            <Card className="p-3 border-yellow-500/30 bg-yellow-500/5">
              <div className="flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 text-yellow-600 flex-shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-medium text-sm text-yellow-700 dark:text-yellow-500">Content Warnings</p>
                  <ul className="text-xs text-yellow-700/80 dark:text-yellow-500/80 space-y-0.5">
                    {csvParseResult.warnings.map((warning, i) => (
                      <li key={i}>
                        <span className="font-medium">Row {warning.rowNumber}:</span> {warning.message}
                      </li>
                    ))}
                  </ul>
                  <p className="text-xs text-muted-foreground mt-1">
                    These sections will still be imported but may need editing.
                  </p>
                </div>
              </div>
            </Card>
          )}

          {/* Preview */}
          {sections.length > 0 && (
            <div className="space-y-2 flex-1 min-h-0">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-green-600" />
                <p className="font-medium">
                  {sections.length} section{sections.length > 1 ? "s" : ""} ready to import
                </p>
              </div>
              <ScrollArea className="h-40 border rounded-lg">
                <div className="p-3 space-y-2">
                  {sections.map((section, i) => {
                    const rowNumber = i + 2;
                    const rowWarnings = !isJSON ? getWarningsForRow(rowNumber) : [];
                    const hasWarning = rowWarnings.length > 0;
                    
                    return (
                      <div
                        key={i}
                        className={`flex items-center justify-between p-2 rounded ${
                          hasWarning ? "bg-yellow-500/10" : "bg-muted/50"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          {hasWarning ? (
                            <AlertTriangle className="h-4 w-4 text-yellow-600" />
                          ) : (
                            <CheckCircle2 className="h-4 w-4 text-green-600" />
                          )}
                          <Badge variant="outline" className="text-xs">
                            {section.type}
                          </Badge>
                          <span className="text-sm font-medium">{section.label}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          {hasWarning && (
                            <span className="text-xs text-yellow-600">
                              {rowWarnings.length} warning{rowWarnings.length > 1 ? 's' : ''}
                            </span>
                          )}
                          <Badge variant="secondary" className="text-xs">
                            {section.layout}
                          </Badge>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </ScrollArea>
            </div>
          )}

          {/* Valid Types Reference (CSV only) */}
          {!isJSON && csvParseResult && csvParseResult.errors.some(e => e.errorType === 'invalid_type') && (
            <div className="text-xs text-muted-foreground p-2 bg-muted/30 rounded">
              <p className="font-medium mb-1">Valid section types:</p>
              <div className="flex flex-wrap gap-1">
                {VALID_TYPES.map(type => (
                  <code key={type} className="bg-muted px-1.5 py-0.5 rounded">{type}</code>
                ))}
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={handleClose}>
            Cancel
          </Button>
          <Button 
            onClick={handleImport} 
            disabled={sections.length === 0}
          >
            {isJSON ? "Restore" : "Import"} {sections.length > 0 && `(${sections.length})`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
