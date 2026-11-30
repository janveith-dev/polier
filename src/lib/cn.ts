import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...klassen: ClassValue[]): string {
  return twMerge(clsx(klassen))
}
