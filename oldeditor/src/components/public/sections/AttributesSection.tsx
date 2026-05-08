import { Badge } from "@/components/ui/badge";
import { 
  Check, Star, Heart, Sparkles, Zap, Shield, 
  Clock, MapPin, Wifi, Car, Accessibility, Music, 
  Users, Calendar, Coffee, Utensils, Camera, Gift,
  ParkingCircle, Dog, Cat, Baby, Bike, Bus, Train,
  Plane, Ship, Anchor, Sun, Moon, CloudSun, Umbrella,
  Snowflake, Flame, Droplet, Wind, Mountain, TreePine,
  Flower2, Leaf, Apple, Grape, Pizza, IceCream, Cake,
  Wine, Beer, Martini, CupSoda, Sandwich, Salad,
  ShoppingBag, ShoppingCart, CreditCard, Wallet, Banknote,
  Ticket, Medal, Trophy, Award, Crown, Gem, Diamond,
  Tv, Radio, Headphones, Mic, Speaker, Volume2,
  Gamepad2, Dices, Puzzle, Target, Flag, Bookmark,
  Bell, Mail, Phone, MessageCircle,
  Link, Globe, Home, Building2,
  School,
  Shirt, Glasses, Watch, Footprints, Dumbbell, 
  CigaretteOff, Thermometer,
  Pill, Cross, AlertTriangle, Info, HelpCircle,
  Lock, Unlock, Key, Eye,
  Wrench, Paintbrush, Palette, Pencil,
  Scissors, Briefcase,
  GraduationCap, BookOpen,
  QrCode, Package,
  Recycle, Percent, Settings
} from "lucide-react";

interface AttributeItem {
  icon?: string;
  label: string;
  url?: string;
}

interface AttributesSectionProps {
  attributes?: (string | AttributeItem)[];
  glowColor?: string;
  alignment?: 'left' | 'center' | 'right';
}

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  check: Check,
  star: Star,
  heart: Heart,
  sparkles: Sparkles,
  zap: Zap,
  shield: Shield,
  clock: Clock,
  calendar: Calendar,
  users: Users,
  gift: Gift,
  trophy: Trophy,
  medal: Medal,
  award: Award,
  crown: Crown,
  gem: Gem,
  diamond: Diamond,
  "map-pin": MapPin,
  parking: ParkingCircle,
  car: Car,
  bike: Bike,
  bus: Bus,
  train: Train,
  plane: Plane,
  ship: Ship,
  anchor: Anchor,
  home: Home,
  building: Building2,
  globe: Globe,
  accessibility: Accessibility,
  wifi: Wifi,
  baby: Baby,
  dog: Dog,
  cat: Cat,
  utensils: Utensils,
  coffee: Coffee,
  pizza: Pizza,
  "ice-cream": IceCream,
  cake: Cake,
  wine: Wine,
  beer: Beer,
  martini: Martini,
  "cup-soda": CupSoda,
  sandwich: Sandwich,
  salad: Salad,
  apple: Apple,
  grape: Grape,
  music: Music,
  headphones: Headphones,
  mic: Mic,
  speaker: Speaker,
  volume: Volume2,
  tv: Tv,
  radio: Radio,
  camera: Camera,
  gamepad: Gamepad2,
  dices: Dices,
  puzzle: Puzzle,
  target: Target,
  sun: Sun,
  moon: Moon,
  "cloud-sun": CloudSun,
  umbrella: Umbrella,
  snowflake: Snowflake,
  flame: Flame,
  droplet: Droplet,
  wind: Wind,
  mountain: Mountain,
  tree: TreePine,
  flower: Flower2,
  leaf: Leaf,
  "shopping-bag": ShoppingBag,
  "shopping-cart": ShoppingCart,
  "credit-card": CreditCard,
  wallet: Wallet,
  banknote: Banknote,
  ticket: Ticket,
  bell: Bell,
  mail: Mail,
  phone: Phone,
  message: MessageCircle,
  cross: Cross,
  thermometer: Thermometer,
  pill: Pill,
  dumbbell: Dumbbell,
  activity: Heart,
  "no-smoking": CigaretteOff,
  alert: AlertTriangle,
  info: Info,
  help: HelpCircle,
  lock: Lock,
  unlock: Unlock,
  key: Key,
  eye: Eye,
  graduation: GraduationCap,
  book: BookOpen,
  briefcase: Briefcase,
  school: School,
  shirt: Shirt,
  glasses: Glasses,
  watch: Watch,
  footprints: Footprints,
  paintbrush: Paintbrush,
  palette: Palette,
  pencil: Pencil,
  scissors: Scissors,
  wrench: Wrench,
  settings: Settings,
  flag: Flag,
  bookmark: Bookmark,
  link: Link,
  "qr-code": QrCode,
  package: Package,
  recycle: Recycle,
  percent: Percent,
};

const getIconComponent = (iconName?: string) => {
  if (!iconName) return Check;
  return ICON_MAP[iconName] || Check;
};

export const AttributesSection = ({ attributes = [], glowColor, alignment = 'left' }: AttributesSectionProps) => {
  if (!attributes.length) {
    return <p className="text-muted-foreground">No attributes added yet</p>;
  }

  const justifyClass = {
    left: 'justify-start',
    center: 'justify-center',
    right: 'justify-end',
  }[alignment];

  const getLabel = (attr: string | AttributeItem): string => {
    if (typeof attr === 'string') return attr;
    return attr.label || '';
  };

  const getIcon = (attr: string | AttributeItem): string | undefined => {
    if (typeof attr === 'string') return undefined;
    return attr.icon;
  };

  // Normalize URL - add protocol if missing
  const normalizeUrl = (url: string): string => {
    if (!url) return "#";
    if (url.startsWith("http://") || url.startsWith("https://") || url.startsWith("/")) {
      return url;
    }
    return `https://${url}`;
  };

  const getUrl = (attr: string | AttributeItem): string | undefined => {
    if (typeof attr === 'string') return undefined;
    const rawUrl = attr.url;
    return rawUrl ? normalizeUrl(rawUrl) : undefined;
  };

  // Use glow color for badge styling, with hex opacity suffixes
  const badgeStyle = glowColor ? {
    backgroundColor: `${glowColor}26`,  // 15% opacity
    borderColor: `${glowColor}4d`,      // 30% opacity
    color: 'var(--color-secondary-text)',
  } : {
    color: 'var(--color-secondary-text)',
  };

  const hoverBgColor = glowColor ? `${glowColor}40` : undefined; // 25% opacity for hover

  return (
    <div className={`flex flex-wrap gap-3 ${justifyClass}`}>
      {attributes.map((attribute, index) => {
        const IconComponent = getIconComponent(getIcon(attribute));
        const url = getUrl(attribute);
        const badgeContent = (
          <>
            <IconComponent className="h-4 w-4" />
            {getLabel(attribute)}
          </>
        );

        if (url) {
          return (
            <a
              key={index}
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex items-center rounded-md px-4 py-2 text-base font-medium gap-2 hover-lift-effect transition-colors border ${!glowColor ? 'bg-accent/15 border-accent/30 hover:bg-accent/25' : ''}`}
              style={badgeStyle}
              onMouseEnter={(e) => hoverBgColor && (e.currentTarget.style.backgroundColor = hoverBgColor)}
              onMouseLeave={(e) => glowColor && (e.currentTarget.style.backgroundColor = `${glowColor}26`)}
            >
              {badgeContent}
            </a>
          );
        }

        return (
          <Badge
            key={index}
            variant="secondary"
            className={`text-base px-4 py-2 gap-2 hover-lift-effect border ${!glowColor ? 'bg-accent/15 border-accent/30' : ''}`}
            style={badgeStyle}
          >
            {badgeContent}
          </Badge>
        );
      })}
    </div>
  );
};
