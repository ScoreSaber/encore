export { twMerge as cn } from 'tailwind-merge';

// base ui also accepts className as a state function, which twMerge can't merge
export type ClassNameProps<Props> = Omit<Props, 'className'> & { className?: string };
