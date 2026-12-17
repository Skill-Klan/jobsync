"use client";

import { Search } from "lucide-react";
import { Input } from "./ui/input";
import { cn } from "@/lib/utils";

interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  inputClassName?: string;
}

export function SearchInput({ value, onChange, placeholder, inputClassName }: SearchInputProps) {
  return (
    <div className="relative flex-1 min-w-[140px] sm:flex-none">
      <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
      <Input
        type="search"
        placeholder={placeholder}
        className={cn("pl-8 h-8 w-full sm:w-[150px] lg:w-[200px]", inputClassName)}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}
