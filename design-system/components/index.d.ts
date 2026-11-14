export type PaletteId = 'dark' | 'light' | 'build' | 'deep';

export interface ButtonProps { variant?: 'primary' | 'secondary' | 'ghost'; size?: 'md' | 'sm'; block?: boolean; disabled?: boolean; onClick?: () => void; children?: any; }
export interface BadgeProps { tone?: 'neutral' | 'marinho' | 'verde' | 'warn' | 'danger'; icon?: 'dot' | 'check' | 'alert' | 'clock'; dot?: boolean; children?: any; }
export interface PlatePreviewProps { palette?: PaletteId; lines?: string[]; size?: 'sm' | 'md' | 'lg'; bare?: boolean; }
export interface PalettePickerProps { value?: PaletteId; defaultValue?: PaletteId; onChange?: (id: PaletteId) => void; label?: string; }
export interface ProductCardProps { title: string; category: string; price?: string; palette?: PaletteId; lines?: string[]; palettes?: PaletteId[]; badge?: string; badgeTone?: BadgeProps['tone']; href?: string; }
export interface PersonalizeFieldProps { label?: string; value?: string; defaultValue?: string; max?: number; hint?: string; placeholder?: string; onChange?: (v: string) => void; }
export interface CartItem { title: string; variant: string; price: string; qty?: number; palette?: PaletteId; lines?: string[]; custom?: string; }
export interface CartSummaryProps { items: CartItem[]; subtotal?: string; frete?: string; prazo?: string; total?: string; cta?: string; title?: string; }
export interface Order { id: string; cliente: string; produto: string; palette: PaletteId; custom?: string; status: 'pago' | 'fila' | 'imprimindo' | 'enviado' | 'atrasado'; prazo: string; }
export interface OrdersTableProps { orders: Order[]; }
export interface MarbleBackgroundProps { fixed?: boolean; }
