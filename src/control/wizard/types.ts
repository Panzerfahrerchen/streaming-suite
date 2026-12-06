import type { SetupPostRequest, SetupSnapshot } from '../../../shared/types';

// What useSetup().post is: resolves to the record, or null on any failure.
export type PostSetup = (body: SetupPostRequest) => Promise<SetupSnapshot | null>;

// A footer button of the wizard shell.
export interface FootButton { label: string; onClick?: () => void; disabled?: boolean; title?: string; arrow?: boolean }
