import { create } from '@bufbuild/protobuf';
import type { GameDoc } from '@nebula/model';
import { DormRoleInfoSchema, type DormRoleInfo } from '@nebula/proto/gen/PublicDorm_pb';

/** Ported from emu.nebula.game.dorm.DormRole. */
export class DormRole {
  roleId: number;
  isVisit = false;
  isInvitationRole = false;

  constructor(roleId: number) {
    this.roleId = roleId;
  }

  static fromDocument(doc: GameDoc): DormRole {
    const role = new DormRole(typeof doc.roleId === 'number' ? doc.roleId : 0);
    role.isVisit = doc.isVisit === true;
    role.isInvitationRole = doc.isInvitationRole === true;
    return role;
  }

  toDocument(): GameDoc {
    return {
      roleId: this.roleId,
      isVisit: this.isVisit,
      isInvitationRole: this.isInvitationRole,
    };
  }

  toProto(): DormRoleInfo {
    return create(DormRoleInfoSchema, {
      RoleId: this.roleId,
      IsVisit: this.isVisit,
      IsInvitationRole: this.isInvitationRole,
    });
  }
}
