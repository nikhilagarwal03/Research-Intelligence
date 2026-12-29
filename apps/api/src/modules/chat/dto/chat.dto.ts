import { RetrievalMethod } from '@research-intelligence/shared';
import { IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export class CreateConversationDto {
  @IsString()
  @MinLength(1)
  knowledgeBaseId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  title?: string;
}

export class AskQuestionDto {
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  question!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  topK?: number;

  @IsOptional()
  @IsEnum(RetrievalMethod)
  retrievalMethod?: RetrievalMethod;
}
