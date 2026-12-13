import { resourceStatus } from './resource.js';
import { installArchitecture } from './architecture.js';
installArchitecture(()=>state?.project,send);
startCompanion(resourceStatus);
